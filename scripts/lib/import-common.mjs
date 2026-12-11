// Shared by the import scripts (old-app snapshot -> WebOrbit). See docs/migration/projects-import.md.
// The snapshot is only ever read (one SELECT per call). Old UUIDs are kept as the new ids.

import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes } from "node:crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
export const flag = (f) => args.includes(f);
export const opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);

export function die(msg) {
  console.error(`import: ${msg}`);
  process.exit(1);
}

/** Target only (imports from a file, e.g. import-seo-products.mjs): the WebOrbit query helper. */
export function connectTarget() {
  const target =
    process.env.SUPABASE_PROJECT_REF ||
    (existsSync(join(root, "supabase/project-ref"))
      ? readFileSync(join(root, "supabase/project-ref"), "utf8").trim()
      : "");
  const token = process.env.SUPABASE_ACCESS_TOKEN || "";
  if (!target) die("no target ref (supabase/project-ref or SUPABASE_PROJECT_REF)");
  if (!token) die("SUPABASE_ACCESS_TOKEN is not set");
  return async (sql) => {
    const res = await fetch(`https://api.supabase.com/v1/projects/${target}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: sql }),
    });
    const text = await res.text();
    if (!res.ok) {
      let msg = text;
      try {
        msg = JSON.parse(text).message ?? text;
      } catch {
        /* keep raw text */
      }
      throw new Error(msg);
    }
    return text ? JSON.parse(text) : [];
  };
}

/** Source/target refs and the two query helpers. */
export function connect() {
  const source = opt("--source");
  const target =
    process.env.SUPABASE_PROJECT_REF ||
    (existsSync(join(root, "supabase/project-ref"))
      ? readFileSync(join(root, "supabase/project-ref"), "utf8").trim()
      : "");
  const token = process.env.SUPABASE_ACCESS_TOKEN || "";
  if (!source) die("--source <snapshot project ref> is required");
  if (!target) die("no target ref (supabase/project-ref or SUPABASE_PROJECT_REF)");
  if (!token) die("SUPABASE_ACCESS_TOKEN is not set");
  if (source === target) die("source and target are the same project");

  /** One query; waits and retries when the Management API rate-limits (429). */
  async function run(ref, sql, attempt = 0) {
    const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query: sql }),
    });
    const text = await res.text();
    if ((res.status === 429 || /too many requests/i.test(text)) && attempt < 8) {
      await new Promise((r) => setTimeout(r, 2000 * 2 ** Math.min(attempt, 4)));
      return run(ref, sql, attempt + 1);
    }
    if (!res.ok) {
      let msg = text;
      try {
        msg = JSON.parse(text).message ?? text;
      } catch {
        /* keep raw text */
      }
      throw new Error(msg);
    }
    return text ? JSON.parse(text) : [];
  }
  /** The snapshot is read-only for us: one SELECT per call, nothing else. */
  async function read(sql) {
    if (!/^\s*(select|with)\b/i.test(sql) || sql.includes(";")) throw new Error("source: one SELECT only");
    const rows = await run(source, `select coalesce(json_agg(x), '[]'::json) as rows from (${sql}) x`);
    return rows[0].rows;
  }
  return { source, target, read, write: (sql) => run(target, sql) };
}

/** JSON as a dollar-quoted jsonb literal (random tag, so no text can close it). */
export function jsonLiteral() {
  const tag = `j${randomBytes(6).toString("hex")}`;
  return (v) => `$${tag}$${JSON.stringify(v)}$${tag}$::jsonb`;
}

export const inList = (ids) => (ids.length ? ids.map((i) => `'${i}'`).join(",") : "null");

/** Count-only report (no names, no emails). */
export function reporter() {
  const report = {};
  return { report, note: (k, n = 1) => (report[k] = (report[k] ?? 0) + n) };
}

/**
 * What WebOrbit already has: staff ids, market codes, client names and ids.
 * With `read`, an old staff id whose login already exists in WebOrbit under another id (same e-mail, e.g. an
 * account made by hand before the import) maps to that WebOrbit person.
 */
export async function targetState(write, read) {
  const [staffRows, marketRows, orgRows, oldStaff] = await Promise.all([
    write("select id, lower(email) as email from public.profiles where kind = 'staff'"),
    write("select id, code from public.markets where code is not null"),
    write("select id, brand_id, lower(trim(name)) as key from public.organizations where deleted_at is null"),
    read
      ? read(`select p.id, lower(trim(p.email)) as email from profiles p
              where exists (select 1 from user_roles ur join roles r on r.name = ur.role where ur.user_id = p.id and r.is_internal)`)
      : [],
  ]);
  const staff = new Set(staffRows.map((r) => r.id));
  const byEmail = new Map(staffRows.filter((r) => r.email).map((r) => [r.email, r.id]));
  const alias = new Map(
    oldStaff.filter((o) => !staff.has(o.id) && byEmail.has(o.email)).map((o) => [o.id, byEmail.get(o.email)]),
  );
  /** WebOrbit id for an old person id (same id, or the same e-mail); the old id when unknown. */
  const personId = (id) => (id ? (alias.get(id) ?? id) : null);
  return {
    staff,
    alias,
    personId,
    isStaff: (id) => (id && staff.has(personId(id)) ? personId(id) : null),
    marketOf: new Map(marketRows.map((r) => [r.code, r.id])),
    takenNames: new Set(orgRows.map((r) => `${r.brand_id}|${r.key}`)),
    existingOrg: new Set(orgRows.map((r) => r.id)),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Old rich text (HTML from the editor and from emails) -> plain text with line breaks. Links keep their address.
// Only real HTML tags are removed: "<name@example.com>" in pasted emails stays as text.
// ---------------------------------------------------------------------------------------------------------------
const TAGS =
  "a|abbr|b|blockquote|body|br|caption|code|col|colgroup|div|em|font|h[1-6]|head|hr|html|i|img|li|meta|ol|p|pre|s|small|span|strike|strong|style|sub|sup|table|tbody|td|tfoot|th|thead|tr|u|ul";
const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
};
export function htmlToText(html) {
  if (!html) return "";
  let s = String(html);
  if (!new RegExp(`<\\/?(${TAGS})\\b`, "i").test(s)) return s.trim();
  s = s.replace(/<(style|head)\b[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href, text) => {
    const t = text.replace(/<[^>]+>/g, "").trim();
    return !t || t === href || href.startsWith("mailto:") ? t || href.replace(/^mailto:/, "") : `${t} (${href})`;
  });
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<li\b[^>]*>/gi, "\n• ");
  s = s.replace(/<\/(td|th)>/gi, "\t");
  s = s.replace(/<hr\b[^>]*>/gi, "\n———\n");
  s = s.replace(/<\/(p|div|h[1-6]|tr|ul|ol|blockquote|pre|table)>/gi, "\n");
  s = s.replace(new RegExp(`<\\/?(${TAGS})\\b[^>]*>`, "gi"), "");
  s = s.replace(/&(#\d+|#x[0-9a-f]+|[a-z0-9]+);/gi, (m, e) => {
    if (e[0] === "#")
      return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
    return ENTITIES[e.toLowerCase()] ?? m;
  });
  return s
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Old organizations and contacts -> WebOrbit rows (P1 rules, docs/migration/lovable-inventory.md §4–5).
 * Brand: Midwest when type mwf; a market set on a non-mwf client = conflict -> WebStix, no market, needs review.
 * Contacts: e-mail lower-case, one per e-mail per client (duplicates merged), one primary per client (the oldest).
 */
/** Stable id for a row made by the import (same input, same id), so re-runs find it. */
export function stableId(...parts) {
  const h = createHash("md5").update(parts.join("|")).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * `links` (optional): old contact_organizations rows. A person who is a contact at a second client gets a contact
 * row there too (WebOrbit keeps one contact row per client, p1-data-model.md).
 */
export function buildClients(orgs, contacts, state, note, links = []) {
  const { isStaff, marketOf, takenNames, existingOrg } = state;
  const newOrgs = [];
  for (const o of orgs) {
    if (existingOrg.has(o.id)) {
      note("clients already in WebOrbit");
      continue;
    }
    const mwf = o.type === "mwf";
    const conflict = !!o.location && !mwf; // decision Q3: WebStix, no market, needs review
    const brand = mwf ? "midwest" : "webstix";
    const market = mwf && o.location ? (marketOf.get(o.location) ?? null) : null;
    const review = conflict || (mwf && !market);
    if (review) note("clients flagged needs review (brand/market unclear)");
    let name = String(o.name ?? "").trim() || "Unnamed client";
    while (takenNames.has(`${brand}|${name.toLowerCase()}`)) {
      name = `${name} (2)`;
      note("clients renamed (duplicate name)");
    }
    takenNames.add(`${brand}|${name.toLowerCase()}`);
    newOrgs.push({
      id: o.id,
      brand_id: brand,
      market_id: market,
      name,
      kind: o.type === "partner" ? "partner" : "direct",
      needs_review: review,
      phone: o.phone || null,
      website: o.website || null,
      address_line1: o.address || null,
      city: o.city || null,
      region: o.state || null,
      postal_code: o.zip_code || null,
      country: o.country || "US",
      social_links: o.social_links && typeof o.social_links === "object" ? o.social_links : {},
      notes: o.notes || null,
      created_at: o.created_at,
      created_by: isStaff(o.created_by),
    });
  }

  // --- Client contacts (one per email per client; one primary per client, the oldest) ---------------------------
  const newContacts = [];
  const contactAlias = new Map(); // dropped duplicate -> kept contact
  const seenEmail = new Map();
  const hasPrimary = new Set();
  for (const c of contacts) {
    const email = c.email ? String(c.email).trim().toLowerCase() || null : null;
    const key = email && `${c.organization_id}|${email}`;
    if (key && seenEmail.has(key)) {
      const keptId = seenEmail.get(key);
      contactAlias.set(c.id, keptId);
      note("contacts merged (same email on one client)");
      // Keep what only the duplicate had.
      const kept = newContacts.find((x) => x.id === keptId);
      if (kept)
        for (const f of ["phone", "mobile", "job_title", "notes"])
          if (!kept[f] && c[f]) {
            kept[f] = c[f];
            note("contact details taken from a merged duplicate");
          }
      continue;
    }
    const first = (c.first_name ?? "").trim();
    const last = (c.last_name ?? "").trim();
    if (!first && !last && !email) {
      note("contacts skipped (no name or email)");
      continue;
    }
    if (key) seenEmail.set(key, c.id);
    const primary = !!c.is_primary && !hasPrimary.has(c.organization_id);
    if (primary) hasPrimary.add(c.organization_id);
    newContacts.push({
      id: c.id,
      organization_id: c.organization_id,
      first_name: first,
      last_name: last,
      email,
      phone: c.phone || null,
      mobile: c.mobile || null,
      job_title: c.job_title || null,
      is_primary: primary,
      notes: c.notes || null,
      created_at: c.created_at,
      created_by: isStaff(c.created_by),
    });
  }

  // --- The same person at a second client (old contact_organizations) ------------------------------------------
  const orgIds = new Set([...existingOrg, ...newOrgs.map((o) => o.id)]);
  const byId = new Map(newContacts.map((c) => [c.id, c]));
  for (const l of links) {
    const base = byId.get(contactAlias.get(l.contact_id) ?? l.contact_id);
    if (!base || base.organization_id === l.organization_id) continue;
    if (!orgIds.has(l.organization_id)) {
      note("second-client links skipped (client not imported)");
      continue;
    }
    if (base.email && seenEmail.has(`${l.organization_id}|${base.email}`)) continue;
    const id = stableId("contact", base.id, l.organization_id);
    if (base.email) seenEmail.set(`${l.organization_id}|${base.email}`, id);
    newContacts.push({
      ...base,
      id,
      organization_id: l.organization_id,
      is_primary: false,
      created_at: l.created_at ?? base.created_at,
    });
    note("contacts added at a second client");
  }

  return { newOrgs, newContacts, contactAlias };
}

/** SQL that inserts the rows from buildClients; skips ids, e-mails and primaries that are already there. */
export function clientsSql(j, newOrgs, newContacts) {
  return `
insert into public.organizations (id, brand_id, market_id, name, kind, needs_review, phone, website, address_line1,
  city, region, postal_code, country, social_links, notes, created_at, created_by)
select id, brand_id, market_id, name, kind, needs_review, phone, website, address_line1, city, region, postal_code,
  country, coalesce(social_links, '{}'), notes, created_at, created_by
from jsonb_to_recordset(${j(newOrgs)}) as x(id uuid, brand_id text, market_id uuid, name text, kind text,
  needs_review boolean, phone text, website text, address_line1 text, city text, region text, postal_code text,
  country text, social_links jsonb, notes text, created_at timestamptz, created_by uuid)
on conflict (id) do nothing;


insert into public.contacts (id, organization_id, first_name, last_name, email, phone, mobile, job_title, is_primary,
  notes, created_at, created_by)
select id, organization_id, first_name, last_name, email, phone, mobile, job_title,
  is_primary and not exists (select 1 from public.contacts c where c.organization_id = x.organization_id and c.is_primary and c.deleted_at is null),
  notes, created_at, created_by
from jsonb_to_recordset(${j(newContacts)}) as x(id uuid, organization_id uuid, first_name text, last_name text,
  email text, phone text, mobile text, job_title text, is_primary boolean, notes text, created_at timestamptz,
  created_by uuid)
where not exists (select 1 from public.contacts c where c.organization_id = x.organization_id and c.email = x.email and c.deleted_at is null)
on conflict (id) do nothing;

-- Re-runs fill details that were missing (never overwrite what someone has typed in WebOrbit).
update public.contacts c set
  phone = coalesce(nullif(c.phone, ''), x.phone),
  mobile = coalesce(nullif(c.mobile, ''), x.mobile),
  job_title = coalesce(nullif(c.job_title, ''), x.job_title),
  notes = coalesce(nullif(c.notes, ''), x.notes)
from jsonb_to_recordset(${j(newContacts)}) as x(id uuid, phone text, mobile text, job_title text, notes text)
where c.id = x.id
  and (c.phone is null and x.phone is not null or c.mobile is null and x.mobile is not null
       or nullif(c.job_title, '') is null and x.job_title is not null or c.notes is null and x.notes is not null);
`;
}

/** The one WebStix "Unassigned" client (decision Q8): holds old rows that have no client, to sort out later. */
export const UNASSIGNED_SQL = `insert into public.organizations (brand_id, name, kind, needs_review)
select 'webstix', 'Unassigned', 'direct', true
where not exists (select 1 from public.organizations where brand_id = 'webstix' and lower(name) = 'unassigned' and deleted_at is null);`;
export const UNASSIGNED_ID = `(select id from public.organizations where brand_id = 'webstix' and lower(name) = 'unassigned' and deleted_at is null limit 1)`;
