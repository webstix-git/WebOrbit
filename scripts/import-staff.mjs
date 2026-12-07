#!/usr/bin/env node
// Staff import from an old-app snapshot (Lovable) into WebOrbit: every staff login (internal roles) that is not
// in WebOrbit yet, with its role and markets. Docs: docs/migration/projects-import.md;
// role mapping: docs/migration/lovable-inventory.md §3 (Identity).
//
//   node scripts/import-staff.mjs --source <snapshot ref>           dry run (counts only, writes nothing)
//   node scripts/import-staff.mjs --source <snapshot ref> --apply   create the logins and profiles
//
// Old ids are kept (projects, comments and tasks then find their people). Passwords: scripts/import-passwords.mjs
// copies the old ones afterwards. No passwords are set here and no e-mails are
// sent: people sign in with a reset link when the switch-over happens. Inactive and deleted people are imported
// deactivated and blocked from signing in. Client logins are a separate step.
// Reads the snapshot with SELECTs only. The service-role key is fetched at run time and kept in memory only.
// Needs SUPABASE_ACCESS_TOKEN.

import { connect, die, flag, inList, reporter } from "./lib/import-common.mjs";

const { read, write, target } = connect();
const apply = flag("--apply");
const token = process.env.SUPABASE_ACCESS_TOKEN;

/** Old role -> WebOrbit brand and role (decided 2026-12-06; decision 5: only the named Super Admin keeps admin). */
const ROLE = {
  sales_rep: ["midwest", "midwest_staff"],
  digital_team: ["midwest", "midwest_staff"],
  guest: ["midwest", "midwest_staff"],
  management: ["midwest", "midwest_manager"],
  user: ["webstix", "employee"],
  admin: ["webstix", "employee"],
  hr: ["webstix", "employee"],
  manager: ["webstix", "manager"],
  super_admin: ["webstix", "employee"],
};
const RANK = ["midwest_manager", "manager", "midwest_staff", "employee"];
const STATUS = { active: "active", inactive: "deactivated", deleted: "deactivated", invited: "invited" };
const lit = (s) => (s == null ? "null" : `'${String(s).replace(/'/g, "''")}'`);

async function main() {
  const t0 = Date.now();
  const people = await read(`
    select p.id, lower(trim(p.email)) as email, nullif(trim(p.full_name), '') as full_name, p.timezone, p.status,
      (select json_agg(distinct ur.role) from user_roles ur join roles r on r.name = ur.role
        where ur.user_id = p.id and r.is_internal) as roles,
      (select json_agg(distinct um.market_value) from user_markets um where um.user_id = p.id) as markets
    from profiles p
    where exists (select 1 from user_roles ur join roles r on r.name = ur.role where ur.user_id = p.id and r.is_internal)
      and p.email is not null`);
  const [have, markets, roles] = await Promise.all([
    write(`select id, lower(email) as email from public.profiles`),
    write(`select id, code from public.markets where code is not null`),
    write(`select id, brand_id, key from public.roles`),
  ]);
  const haveId = new Set(have.map((r) => r.id));
  const haveEmail = new Set(have.map((r) => r.email));
  const marketOf = new Map(markets.map((m) => [m.code, m.id]));
  const roleKeys = new Set(roles.map((r) => `${r.brand_id}|${r.key}`));
  const { report, note } = reporter();

  const todo = [];
  for (const p of people) {
    if (haveId.has(p.id)) {
      note("already in WebOrbit");
      continue;
    }
    if (haveEmail.has(p.email)) {
      note("skipped: the e-mail is already used by another WebOrbit login");
      continue;
    }
    const mapped = (p.roles ?? []).map((r) => ROLE[r]).filter(Boolean);
    if (!mapped.length) {
      note("skipped: no staff role WebOrbit knows");
      continue;
    }
    // A WebStix role wins over a Midwest one for @webstix.com people; otherwise the highest role.
    const wsx = p.email.endsWith("@webstix.com");
    const pick = mapped.toSorted((a, b) => {
      if (wsx && a[0] !== b[0]) return a[0] === "webstix" ? -1 : 1;
      return RANK.indexOf(a[1]) - RANK.indexOf(b[1]);
    })[0];
    const [brand, role] = pick;
    if (!roleKeys.has(`${brand}|${role}`)) die(`role ${brand}/${role} is missing in WebOrbit`);
    const status = STATUS[p.status] ?? "deactivated";
    const marketIds = brand === "midwest" ? (p.markets ?? []).map((m) => marketOf.get(m)).filter(Boolean) : [];
    if (brand === "midwest" && !marketIds.length) note("Midwest staff with no market (see nothing until one is set)");
    note(`${brand} ${role}${status === "active" ? "" : ` (${status})`}`);
    todo.push({
      ...p,
      brand,
      role,
      status,
      marketIds,
      timezone: p.timezone || (brand === "midwest" ? "America/Chicago" : "Asia/Kolkata"),
      full_name: p.full_name || p.email.split("@")[0],
    });
  }

  if (!apply || !todo.length) {
    console.log(
      `import: ${apply ? "nothing new" : "DRY RUN (nothing written)"} · staff · ${((Date.now() - t0) / 1000).toFixed(1)}s`,
    );
    console.log("read from the snapshot:", { staff: people.length, to_import: todo.length });
    console.log("check report:", report);
    return;
  }

  // Logins: the auth admin API with the service-role key (fetched now, kept in memory only).
  const keys = await fetch(`https://api.supabase.com/v1/projects/${target}/api-keys`, {
    headers: { Authorization: `Bearer ${token}` },
  }).then((r) => r.json());
  const service = keys.find((k) => k.name === "service_role")?.api_key;
  if (!service) die("could not read the service-role key");
  const auth = (path, body) =>
    fetch(`https://${target}.supabase.co/auth/v1/admin${path}`, {
      method: "POST",
      headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then(async (r) => ({ ok: r.ok, body: await r.json() }));

  let created = 0;
  for (const p of todo) {
    const r = await auth("/users", {
      id: p.id,
      email: p.email,
      email_confirm: true,
      app_metadata: { kind: "staff", brand_id: p.brand, timezone: p.timezone },
      user_metadata: { full_name: p.full_name },
      ...(p.status === "deactivated" ? { ban_duration: "876000h" } : {}),
    });
    if (!r.ok)
      die(`creating a login failed (${r.body.error_code || r.body.msg || "error"}); ${created} created so far`);
    created++;
  }

  // Profiles, roles, markets: one transaction.
  const values = todo
    .map(
      (p) =>
        `('${p.id}'::uuid, ${lit(p.brand)}, ${lit(p.role)}, ${lit(p.status)}, ${lit(p.full_name)}, ${lit(p.timezone)})`,
    )
    .join(",\n");
  const marketRows = todo.flatMap((p) => p.marketIds.map((m) => `('${p.id}'::uuid, '${m}'::uuid)`));
  const result = await write(`
begin;
create temp table imp_staff (id uuid, brand_id text, role text, status text, full_name text, timezone text) on commit drop;
insert into imp_staff values ${values};
update public.profiles p set kind = 'staff', brand_id = s.brand_id, status = s.status, full_name = s.full_name,
  display_name = s.full_name, timezone = s.timezone
from imp_staff s where p.id = s.id;
insert into public.user_roles (profile_id, role_id)
select s.id, r.id from imp_staff s join public.roles r on r.brand_id = s.brand_id and r.key = s.role
on conflict do nothing;
${marketRows.length ? `insert into public.profile_markets (profile_id, market_id) values ${marketRows.join(",")} on conflict do nothing;` : ""}
select
  (select count(*) from public.profiles where id in (${inList(todo.map((p) => p.id))}))::int as imported,
  (select count(*) from public.profiles where kind = 'staff')::int as staff,
  (select count(*) from public.profiles where kind = 'staff' and status = 'active')::int as active_staff,
  (select count(*) from public.profiles where kind = 'staff' and brand_id = 'midwest')::int as midwest_staff,
  (select count(*) from public.profile_markets)::int as market_links;
commit;`);
  console.log(`import: APPLIED · staff · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log("logins created:", created);
  console.log("in WebOrbit after the run:", result[0]);
  console.log("check report:", report);
}

main().catch((e) => die(e.message));
