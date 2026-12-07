#!/usr/bin/env node
// Projects import from an old-app snapshot (Lovable) into WebOrbit. Docs: docs/migration/projects-import.md
//
//   node scripts/import-projects.mjs --source <snapshot ref>            dry run, active projects (rolls back)
//   node scripts/import-projects.mjs --source <snapshot ref> --apply    import active projects
//   node scripts/import-projects.mjs --source <snapshot ref> --all      every project (later: the old ones)
//
// Reads the snapshot with SELECTs only. Writes to the WebOrbit project in supabase/project-ref (or
// SUPABASE_PROJECT_REF) in one transaction. Old UUIDs are kept as the new ids, so a re-run skips what is
// already there and the full client import (P1) can take over the clients brought in here.
// Brings: projects, deliverables (old "project tasks"), their comments (the conversations), members, and the
// clients and client contacts these projects need. Prints counts only (no names, no emails).
// Needs SUPABASE_ACCESS_TOKEN.

import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);

const source = opt("--source");
const target = process.env.SUPABASE_PROJECT_REF || readFileSync(join(root, "supabase/project-ref"), "utf8").trim();
const token = process.env.SUPABASE_ACCESS_TOKEN || "";
const apply = flag("--apply");
const all = flag("--all");

function die(msg) {
  console.error(`import: ${msg}`);
  process.exit(1);
}
if (!source) die("--source <snapshot project ref> is required");
if (!token) die("SUPABASE_ACCESS_TOKEN is not set");
if (source === target) die("source and target are the same project");
if (!existsSync(join(root, "supabase/project-ref")) && !process.env.SUPABASE_PROJECT_REF) die("no target ref");

async function run(ref, sql) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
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
}
/** The snapshot is read-only for us: one SELECT per call, nothing else. */
async function read(sql) {
  if (!/^\s*(select|with)\b/i.test(sql) || sql.includes(";")) throw new Error("source: one SELECT only");
  const rows = await run(source, `select coalesce(json_agg(x), '[]'::json) as rows from (${sql}) x`);
  return rows[0].rows;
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

const inList = (ids) => (ids.length ? ids.map((i) => `'${i}'`).join(",") : "null");
const minutes = (h) => (h == null ? null : Math.round(Number(h) * 60));

/** Name for an old comment author who is not in WebOrbit. Never built from an email address (rule 7). */
const authorName = (c) =>
  String(c.author_name ?? "").trim() ||
  (String(c.author_email ?? "")
    .toLowerCase()
    .endsWith("@webstix.com")
    ? "WebStix team"
    : "Client");

const PROJECT_TYPE = { client_quick: "website_quick", client_regular: "website_regular", internal: "internal" };
const DELIVERABLE_STATUS = {
  "yet to start": "not_started",
  "in progress": "in_progress",
  "waiting for response": "waiting",
  "on hold": "waiting",
  completed: "completed",
};

async function main() {
  const t0 = Date.now();
  // --- Read the snapshot ----------------------------------------------------------------------------------------
  const projects = await read(`
    select p.*, s.name as status_name, s.type as status_type
    from projects p left join project_statuses s on s.id = p.status_id
    ${all ? "" : "where s.type = 'open'"}`);
  const projectIds = projects.map((p) => p.id);
  const pin = inList(projectIds);
  const orgIds = [...new Set(projects.map((p) => p.organization_id).filter(Boolean))];
  const [orgs, contacts, members, deliverables, comments] = await Promise.all([
    read(`select * from organizations where id in (${inList(orgIds)})`),
    read(`select * from contacts where organization_id in (${inList(orgIds)}) order by created_at, id`),
    read(`select * from project_members where project_id in (${pin})`),
    read(`select t.*, s.name as status_name, c.name as stage_name
          from project_tasks t left join project_statuses s on s.id = t.status_id
          left join project_task_categories c on c.id = t.category_id
          where t.project_id in (${pin})`),
    read(`select c.* from project_task_comments c join project_tasks t on t.id = c.task_id
          where t.project_id in (${pin}) order by c.created_at, c.id`),
  ]);

  // --- What WebOrbit already has ----------------------------------------------------------------------------------
  const [staffRows, marketRows, orgRows] = await Promise.all([
    run(target, "select id from public.profiles where kind = 'staff'"),
    run(target, "select id, code from public.markets where code is not null"),
    run(target, "select id, brand_id, lower(trim(name)) as key from public.organizations where deleted_at is null"),
  ]);
  const staff = new Set(staffRows.map((r) => r.id));
  const marketOf = new Map(marketRows.map((r) => [r.code, r.id]));
  const takenNames = new Set(orgRows.map((r) => `${r.brand_id}|${r.key}`));
  const existingOrg = new Set(orgRows.map((r) => r.id));
  const isStaff = (id) => (id && staff.has(id) ? id : null);
  const report = {};
  const note = (k, n = 1) => (report[k] = (report[k] ?? 0) + n);

  // --- Clients (brand and market by the P1 rule: Midwest when type mwf or a market is set) ----------------------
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
    if (existingOrg.has(c.organization_id)) continue; // that client's contacts come with the P1 import
    const email = c.email ? String(c.email).trim().toLowerCase() || null : null;
    const key = email && `${c.organization_id}|${email}`;
    if (key && seenEmail.has(key)) {
      contactAlias.set(c.id, seenEmail.get(key));
      note("contacts merged (same email on one client)");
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
  const contactIds = new Set(newContacts.map((c) => c.id));

  // --- Projects ----------------------------------------------------------------------------------------------------
  let needUnassigned = false;
  const newProjects = projects.map((p) => {
    let type = PROJECT_TYPE[p.project_type] ?? "website_regular";
    if (!p.project_type) note("projects with no type (imported as Regular)");
    let org = p.organization_id;
    if (type === "internal" && org) {
      note("internal projects that had a client (client link dropped)");
      org = null;
    } else if (type !== "internal" && !org) {
      note("client projects with no client (put under Unassigned)");
      needUnassigned = true;
      org = "unassigned";
    }
    if (!p.status_name) note("projects with no status (default status)");
    const owners = new Set([p.owner_id, ...(p.owner_ids ?? [])].filter(Boolean));
    return {
      id: p.id,
      name: String(p.name ?? "").trim() || "Untitled project",
      description: htmlToText(p.description) || null,
      type,
      organization_id: org,
      status_name: p.status_name ?? null,
      closed: p.status_type === "closed",
      sales_rep_id: isStaff(p.sales_rep_id),
      estimate_low_minutes: minutes(p.estimated_hours_low),
      estimate_high_minutes:
        p.estimated_hours_low != null &&
        p.estimated_hours_high != null &&
        Number(p.estimated_hours_high) < Number(p.estimated_hours_low)
          ? null
          : minutes(p.estimated_hours_high),
      target_on: p.target_completion_date,
      next_step_text: p.next_step_text || null,
      next_step_owner_id: isStaff(p.next_step_owner_id),
      next_step_due_on: p.next_step_due_date,
      completed_at: p.status_type === "closed" ? p.updated_at : null,
      created_at: p.created_at,
      created_by: isStaff(p.created_by),
      owners: [...owners],
    };
  });
  const projectById = new Map(newProjects.map((p) => [p.id, p]));

  // --- Members: staff who are in WebOrbit, and client contacts ------------------------------------------------------
  const newMembers = [];
  const seenMember = new Set();
  const addMember = (projectId, profile, contact, isOwner, notify, createdAt) => {
    const k = `${projectId}|${profile ?? ""}|${contact ?? ""}`;
    if (seenMember.has(k)) return;
    seenMember.add(k);
    newMembers.push({
      project_id: projectId,
      profile_id: profile,
      contact_id: contact,
      is_owner: isOwner,
      notify_on_comments: notify,
      created_at: createdAt,
    });
  };
  for (const m of members) {
    const p = projectById.get(m.project_id);
    if (m.user_id) {
      if (!staff.has(m.user_id)) {
        note("staff members skipped (person not in WebOrbit yet)");
        continue;
      }
      addMember(
        m.project_id,
        m.user_id,
        null,
        p.owners.includes(m.user_id),
        m.notify_on_comments ?? true,
        m.created_at,
      );
    } else if (m.contact_id) {
      const c = contactAlias.get(m.contact_id) ?? m.contact_id;
      if (!contactIds.has(c) || p.organization_id !== newContacts.find((x) => x.id === c)?.organization_id) {
        note("client members skipped (contact not on the project's client)");
        continue;
      }
      addMember(m.project_id, null, c, false, m.notify_on_comments ?? true, m.created_at);
    }
  }
  for (const p of newProjects)
    for (const o of p.owners)
      if (staff.has(o)) addMember(p.id, o, null, true, true, p.created_at);
      else note("project owners skipped (person not in WebOrbit yet)");

  // --- Deliverables (old project tasks) --------------------------------------------------------------------------
  const newDeliverables = deliverables.map((d) => {
    const status = DELIVERABLE_STATUS[(d.status_name ?? "").toLowerCase()] ?? "not_started";
    if (d.assigned_to && !staff.has(d.assigned_to)) note("deliverable assignees dropped (person not in WebOrbit yet)");
    return {
      id: d.id,
      project_id: d.project_id,
      stage_name: d.stage_name ?? null,
      name: String(d.name ?? "").trim() || "Untitled",
      description: htmlToText(d.description) || null,
      status,
      assignee_id: isStaff(d.assigned_to),
      old_assignee: d.assigned_to,
      due_on: d.estimated_finish_date,
      estimate_minutes: d.estimated_hours == null ? null : Math.max(0, Math.round(Number(d.estimated_hours) * 60)),
      visibility: d.visibility === "public" && !d.is_internal ? "client" : "team",
      sort_order: d.sort_order ?? 100,
      completed_at: status === "completed" ? d.updated_at : null,
      created_at: d.created_at,
      created_by: isStaff(d.created_by),
    };
  });
  const deliverableVis = new Map(newDeliverables.map((d) => [d.id, d.visibility]));

  // --- Comments (the conversations) ------------------------------------------------------------------------------
  const newComments = [];
  for (const c of comments) {
    let body = htmlToText(c.content);
    const files = Array.isArray(c.attachments) ? c.attachments : [];
    if (files.length) {
      note("comments with attachments (listed as links to the old app)");
      note("attachments listed", files.length);
      body += `\n\n${files.map((f) => `Attachment (old app): ${f.name ?? "file"}${f.url ? ` ${f.url}` : ""}`).join("\n")}`;
    }
    body = body.trim();
    if (!body) {
      note("comments skipped (empty)");
      continue;
    }
    const author = isStaff(c.author_id);
    if (!author)
      note(
        c.author_id
          ? "comment authors kept by name (not in WebOrbit)"
          : "comment authors kept by name (email / client)",
      );
    newComments.push({
      id: c.id,
      deliverable_id: c.task_id,
      author_id: author,
      legacy_author: author ? null : authorName(c),
      old_author: c.author_id,
      body,
      visibility: deliverableVis.get(c.task_id) ?? "team",
      source: c.is_from_email ? "email" : "app",
      created_at: c.created_at,
    });
  }

  // --- Write, in one transaction ---------------------------------------------------------------------------------
  const tag = `j${randomBytes(6).toString("hex")}`;
  const j = (v) => `$${tag}$${JSON.stringify(v)}$${tag}$::jsonb`;
  const sql = `
begin;
create temp table imp_started on commit drop as select now() as at;

insert into public.organizations (id, brand_id, market_id, name, kind, needs_review, phone, website, address_line1,
  city, region, postal_code, country, social_links, notes, created_at, created_by)
select id, brand_id, market_id, name, kind, needs_review, phone, website, address_line1, city, region, postal_code,
  country, coalesce(social_links, '{}'), notes, created_at, created_by
from jsonb_to_recordset(${j(newOrgs)}) as x(id uuid, brand_id text, market_id uuid, name text, kind text,
  needs_review boolean, phone text, website text, address_line1 text, city text, region text, postal_code text,
  country text, social_links jsonb, notes text, created_at timestamptz, created_by uuid)
on conflict (id) do nothing;

${
  needUnassigned
    ? `insert into public.organizations (brand_id, name, kind, needs_review)
select 'webstix', 'Unassigned', 'direct', true
where not exists (select 1 from public.organizations where brand_id = 'webstix' and lower(name) = 'unassigned' and deleted_at is null);`
    : ""
}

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

create temp table imp_projects on commit drop as
select x.*, case when x.organization_id = 'unassigned'
  then (select id from public.organizations where brand_id = 'webstix' and lower(name) = 'unassigned' and deleted_at is null limit 1)
  else x.organization_id::uuid end as org
from jsonb_to_recordset(${j(newProjects)}) as x(id uuid, name text, description text, type text, organization_id text,
  status_name text, sales_rep_id uuid, estimate_low_minutes int, estimate_high_minutes int, target_on date,
  next_step_text text, next_step_owner_id uuid, next_step_due_on date, completed_at timestamptz,
  created_at timestamptz, created_by uuid);

insert into public.projects (id, legacy_id, name, description, type, organization_id, status_id, sales_rep_id,
  estimate_low_minutes, estimate_high_minutes, target_on, next_step_text, next_step_owner_id, next_step_due_on,
  completed_at, created_at, created_by)
select p.id, p.id::text, p.name, p.description, p.type, p.org,
  (select s.id from public.project_statuses s
   where s.brand_id = coalesce((select o.brand_id from public.organizations o where o.id = p.org), 'webstix')
     and lower(s.name) = lower(p.status_name)),
  p.sales_rep_id, p.estimate_low_minutes, p.estimate_high_minutes, p.target_on, p.next_step_text,
  p.next_step_owner_id, p.next_step_due_on, p.completed_at, p.created_at, p.created_by
from imp_projects p
on conflict (id) do nothing;

insert into public.project_members (project_id, profile_id, contact_id, is_owner, notify_on_comments, created_at)
select x.project_id, x.profile_id, x.contact_id, x.is_owner, x.notify_on_comments, x.created_at
from jsonb_to_recordset(${j(newMembers)}) as x(project_id uuid, profile_id uuid, contact_id uuid, is_owner boolean,
  notify_on_comments boolean, created_at timestamptz)
where (x.profile_id is not null
       or exists (select 1 from public.contacts c join public.projects p on p.organization_id = c.organization_id
                  where c.id = x.contact_id and p.id = x.project_id))
  and exists (select 1 from public.projects p where p.id = x.project_id)
  and not exists (select 1 from public.project_members m where m.project_id = x.project_id
                  and (m.profile_id = x.profile_id or m.contact_id = x.contact_id));

create temp table imp_deliverables on commit drop as
select * from jsonb_to_recordset(${j(newDeliverables)}) as x(id uuid, project_id uuid, stage_name text, name text,
  description text, status text, assignee_id uuid, old_assignee uuid, due_on date, estimate_minutes int, visibility text, sort_order int,
  completed_at timestamptz, created_at timestamptz, created_by uuid);

insert into public.deliverables (id, legacy_id, project_id, stage_id, name, description, status, assignee_id, due_on,
  estimate_minutes, visibility, sort_order, created_at, created_by)
select d.id, d.id::text, d.project_id,
  (select s.id from public.project_stages s join public.projects p on p.brand_id = s.brand_id
   where p.id = d.project_id and lower(s.name) = lower(d.stage_name)),
  d.name, d.description, d.status, d.assignee_id, d.due_on, coalesce(d.estimate_minutes, 0), d.visibility,
  coalesce(d.sort_order, 100),
  d.created_at, d.created_by
from imp_deliverables d
on conflict (id) do nothing;

-- Keep the old completion time (the insert stamps now()).
update public.deliverables t set completed_at = d.completed_at
from imp_deliverables d
where t.id = d.id and t.status = 'completed' and d.completed_at is not null
  and t.completed_at >= (select at from imp_started);

create temp table imp_comments on commit drop as
select * from jsonb_to_recordset(${j(newComments)}) as x(id uuid, deliverable_id uuid, author_id uuid, old_author uuid,
  legacy_author text, body text, visibility text, source text, created_at timestamptz);
insert into public.deliverable_comments (id, deliverable_id, author_id, legacy_author, body, visibility, source,
  created_at, created_by)
select x.id, x.deliverable_id, x.author_id, x.legacy_author, x.body, x.visibility, x.source, x.created_at, x.author_id
from imp_comments x
where exists (select 1 from public.deliverables d where d.id = x.deliverable_id)
on conflict (id) do nothing;

-- Re-runs: people imported since the last run (old ids are kept) take their place on earlier imported rows.
update public.deliverable_comments c set author_id = x.old_author, legacy_author = null
from imp_comments x
where c.id = x.id and c.author_id is null and x.old_author is not null
  and exists (select 1 from public.profiles p where p.id = x.old_author and p.kind = 'staff');
update public.deliverables d set assignee_id = x.old_assignee
from imp_deliverables x
where d.id = x.id and d.assignee_id is null and x.old_assignee is not null
  and exists (select 1 from public.profiles p where p.id = x.old_assignee and p.kind = 'staff');

-- Activity: the triggers stamped the import time; replace those rows with the old dates.
delete from public.project_activity a
where a.created_at >= (select at from imp_started)
  and a.project_id in (select id from imp_projects)
  and a.event in ('created', 'deliverable_added', 'comment_added');
insert into public.project_activity (brand_id, project_id, event, to_value, actor_id, created_at)
select p.brand_id, p.id, 'created', jsonb_build_object('name', p.name), p.created_by, p.created_at
from public.projects p where p.id in (select id from imp_projects)
  and not exists (select 1 from public.project_activity a where a.project_id = p.id and a.event = 'created');
insert into public.project_activity (brand_id, project_id, deliverable_id, event, to_value, actor_id, created_at)
select d.brand_id, d.project_id, d.id, 'deliverable_added', jsonb_build_object('name', d.name), d.created_by, d.created_at
from public.deliverables d where d.project_id in (select id from imp_projects)
  and not exists (select 1 from public.project_activity a where a.deliverable_id = d.id and a.event = 'deliverable_added');
insert into public.project_activity (brand_id, project_id, deliverable_id, event, to_value, actor_id, created_at)
select c.brand_id, d.project_id, d.id, 'comment_added', to_jsonb(c.visibility), c.author_id, c.created_at
from public.deliverable_comments c join public.deliverables d on d.id = c.deliverable_id
where d.project_id in (select id from imp_projects)
  and c.created_at < (select at from imp_started)
  and (select count(*) from public.project_activity a where a.deliverable_id = d.id and a.event = 'comment_added')
      < (select count(*) from public.deliverable_comments c2 where c2.deliverable_id = d.id);

select
  (select count(*) from public.projects where id in (select id from imp_projects))::int as projects,
  (select count(*) from public.projects p where p.id in (select id from imp_projects) and p.status_id is null)::int as projects_without_status,
  (select count(*) from public.deliverables where project_id in (select id from imp_projects))::int as deliverables,
  (select count(*) from public.deliverables where project_id in (select id from imp_projects) and stage_id is not null)::int as deliverables_with_stage,
  (select count(*) from public.deliverable_comments c join public.deliverables d on d.id = c.deliverable_id
     where d.project_id in (select id from imp_projects))::int as comments,
  (select count(*) from public.project_members where project_id in (select id from imp_projects))::int as members,
  (select count(*) from public.organizations where id in (select org from imp_projects))::int as clients,
  (select count(*) from public.contacts c where c.organization_id in (select org from imp_projects))::int as contacts,
  (select count(*) from public.projects where code is not null and id in (select id from imp_projects))::int as with_code;
${apply ? "commit;" : "rollback;"}`;

  const result = await run(target, sql);
  const after = Array.isArray(result) ? result[0] : result;
  console.log(
    `import: ${apply ? "APPLIED" : "DRY RUN (rolled back)"} · ${all ? "all projects" : "active projects"} · ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
  console.log("read from the snapshot:", {
    projects: projects.length,
    deliverables: deliverables.length,
    comments: comments.length,
    members: members.length,
    clients: orgs.length,
    contacts: contacts.length,
  });
  console.log("in WebOrbit after the run:", after);
  console.log("check report:", report);
}

main().catch((e) => die(e.message));
