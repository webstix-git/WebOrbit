#!/usr/bin/env node
// Day Planner import from an old-app snapshot (Lovable) into WebOrbit Tasks. Docs: docs/migration/projects-import.md
//
//   node scripts/import-tasks.mjs --source <snapshot ref>            dry run (every batch rolls back)
//   node scripts/import-tasks.mjs --source <snapshot ref> --apply    import
//   options: --batch <n> tasks per transaction (default 400; the API refuses larger requests)
//
// Run after clients, domains, staff and projects (their ids are kept, so tasks find them).
// Reads the snapshot with SELECTs only. Each batch is one transaction; old UUIDs are kept, so a re-run skips what
// is already there and re-links people who were imported since. Prints counts and hour totals only.
// Brings: planner tasks, assignees, daily logs + day plans (-> task_day_logs), timer sessions (-> task_time_entries),
// the task history (-> task_activity, with the old dates) and late-working sessions.
// Mapping: docs/product/tasks-scope.md §7.

import {
  connect,
  die,
  flag,
  htmlToText,
  inList,
  jsonLiteral,
  opt,
  reporter,
  targetState,
  UNASSIGNED_ID,
  UNASSIGNED_SQL,
} from "./lib/import-common.mjs";

const { read, write } = connect();
const apply = flag("--apply");
const BATCH = Number(opt("--batch") ?? 400);
const MIN_PER_HOUR = 60;
const minutes = (h) => Math.round(Number(h ?? 0) * MIN_PER_HOUR);
const STATUS = new Set(["not_started", "in_progress", "on_hold", "completed"]);
const RECURRENCE = new Set(["daily", "weekly", "monthly"]);
/** Old category names with typos -> WebOrbit names. */
const CATEGORY_FIX = { "business devlopment": "Business Development" };
/** Old task_type values -> WebOrbit task_types names (the list shown as "Activity (old)"). */
const TYPE_NAME = {
  general: "General",
  bug: "Bug fix",
  email: "Email",
  meeting: "Meeting",
  design: "Design",
  review: "Review",
  research: "Research",
  other: "Other",
  technical: "Technical",
  newsletter: "Newsletter",
};
/** Internal categories that no longer have an internal project (removed in WebOrbit): their tasks go here. */
const FALLBACK_INTERNAL = "Internal Projects";
const LIVE_DAYS = 14;
const DAY_MS = 86_400_000;
const hours = (m) => Math.round(Number(m) / MIN_PER_HOUR);
function add(o, r) {
  for (const [k, v] of Object.entries(r ?? {})) o[k] = (o[k] ?? 0) + Number(v);
}
const isoDay = (d) => d.toISOString().slice(0, 10);

/** Next date of a series on or after today (so the nightly job does not back-fill missed days). */
function nextOn(from, every, unit, today) {
  const d = new Date(`${from ?? today}T00:00:00Z`);
  const step = () =>
    unit === "daily"
      ? d.setUTCDate(d.getUTCDate() + every)
      : unit === "weekly"
        ? d.setUTCDate(d.getUTCDate() + 7 * every)
        : d.setUTCMonth(d.getUTCMonth() + every);
  for (let i = 0; i < 5000 && isoDay(d) < today; i++) step();
  return isoDay(d);
}

/** Old history event -> WebOrbit task_activity row (null = not kept). */
function mapActivity(a, personId, catName) {
  const from = a.from_value ?? {};
  const to = a.to_value ?? {};
  const base = { task_id: a.planner_task_id, actor: personId(a.actor_id), created_at: a.created_at };
  switch (a.event_type) {
    case "created":
      return { ...base, event: "created", to_value: { name: to.name ?? null } };
    case "status_changed":
    case "completed":
    case "reopened":
      return { ...base, event: a.event_type, from_value: from.status ?? null, to_value: to.status ?? null };
    case "rescheduled":
      return {
        ...base,
        event: "rescheduled",
        from_value: { scheduled_on: from.scheduled_date ?? null, due_on: null },
        to_value: { scheduled_on: to.scheduled_date ?? null, due_on: null },
      };
    case "approved_hours_changed":
      return {
        ...base,
        event: "billable_changed",
        from_value: minutes(from.approved_hours),
        to_value: minutes(to.approved_hours),
      };
    case "owner_changed":
      return { ...base, event: "owner_changed", from_value: personId(from.owner_id), to_value: personId(to.owner_id) };
    case "category_changed":
      return {
        ...base,
        event: "category_changed",
        cat_from: catName.get(from.category_id) ?? null,
        cat_to: catName.get(to.category_id) ?? null,
      };
    case "day_logged":
    case "time_logged":
      if (to.time_spent_hours == null) return null;
      return {
        ...base,
        event: "time_logged",
        from_value: from.time_spent_hours == null ? null : minutes(from.time_spent_hours),
        to_value: {
          date: to.log_date ?? null,
          profile_id: base.actor,
          minutes: minutes(to.time_spent_hours),
          source: "manual",
        },
      };
    default:
      // timer_*, testing_*, time_adjusted, deliverable_linked, day_updated: kept under their old name.
      return {
        ...base,
        event: a.event_type,
        from_value: a.from_value,
        to_value: a.message ? { ...to, message: a.message } : a.to_value,
      };
  }
}

async function main() {
  const t0 = Date.now();
  const today = isoDay(new Date());
  const [oldCats, tasks, oldDomains] = await Promise.all([
    read(`select id, name from planner_task_categories`),
    read(`select * from planner_tasks order by (recurrence_parent_id is not null), task_seq`),
    read(`select d.id, d.domain_name as name from domains d
          where d.id in (select unnest(domain_ids) from planner_tasks where array_length(domain_ids, 1) > 1)`),
  ]);
  const domainName = new Map(oldDomains.map((d) => [d.id, String(d.name ?? "").trim()]));
  const catName = new Map(oldCats.map((c) => [c.id, CATEGORY_FIX[c.name.trim().toLowerCase()] ?? c.name.trim()]));

  // --- What WebOrbit already has ----------------------------------------------------------------------------------
  const state = await targetState(write, read);
  const { isStaff, personId } = state;
  const [doms, projs, dels, ips, codes] = await Promise.all([
    write("select id, organization_id from public.domains"),
    write("select id, organization_id from public.projects"),
    write("select id, project_id from public.deliverables"),
    write("select name from public.internal_projects where brand_id = 'webstix'"),
    write("select id, code from public.tasks"),
  ]);
  const domOrg = new Map(doms.map((d) => [d.id, d.organization_id]));
  const projOrg = new Map(projs.map((p) => [p.id, p.organization_id]));
  const delProj = new Map(dels.map((d) => [d.id, d.project_id]));
  const internal = new Set(ips.map((i) => i.name.toLowerCase()));
  const codeOwner = new Map(codes.map((c) => [c.code, c.id]));
  const { report, note } = reporter();

  // --- Recurring series: only the first task carries the rule (WebOrbit copies from it), and only if still in use.
  const series = new Map();
  const taskIds = new Set(tasks.map((t) => t.id));
  for (const t of tasks) {
    if (!t.is_recurring && !t.recurrence_parent_id) continue;
    const key = t.recurrence_parent_id && taskIds.has(t.recurrence_parent_id) ? t.recurrence_parent_id : t.id;
    const s = series.get(key) ?? { last: null, next: null, open: false };
    if (t.scheduled_date && (!s.last || t.scheduled_date > s.last)) s.last = t.scheduled_date;
    if (t.recurrence_next_date && (!s.next || t.recurrence_next_date > s.next)) s.next = t.recurrence_next_date;
    if (t.status !== "completed") s.open = true;
    series.set(key, s);
  }
  const liveSince = isoDay(new Date(Date.now() - LIVE_DAYS * DAY_MS));

  // --- Tasks -------------------------------------------------------------------------------------------------------
  const rows = [];
  for (const t of tasks) {
    const cat = catName.get(t.category_id) ?? null;
    let dom = t.domain_id ?? t.domain_ids?.[0] ?? null;
    if (t.domain_ids?.length > 1) note("tasks with several domains (first kept, the rest listed in the description)");
    if (dom && !domOrg.has(dom)) {
      note("task domains not in WebOrbit (dropped)");
      dom = null;
    }
    const project = t.project_id && projOrg.has(t.project_id) ? t.project_id : null;
    if (t.project_id && !project) note("task projects not in WebOrbit (dropped)");
    const deliverable = t.project_task_id && delProj.get(t.project_task_id) === project ? t.project_task_id : null;
    if (t.project_task_id && !deliverable) note("task deliverables not in WebOrbit or on another project (dropped)");

    let kind = "client";
    let org = null;
    let ip = null;
    if (project) {
      org = projOrg.get(project);
      if (!org) {
        kind = "internal";
        ip = cat && internal.has(cat.toLowerCase()) ? cat : FALLBACK_INTERNAL;
        dom = null;
      } else if (dom && domOrg.get(dom) !== org) {
        note("task domains on another client than the project (dropped)");
        dom = null;
      }
    } else if (dom) {
      org = domOrg.get(dom);
    } else if (cat && internal.has(cat.toLowerCase())) {
      kind = "internal";
      ip = cat;
    } else if (cat === "AI Projects" || cat === "Project Management") {
      kind = "internal";
      ip = FALLBACK_INTERNAL;
      note(`internal tasks of a removed internal project (put under ${FALLBACK_INTERNAL})`);
    } else {
      org = "unassigned";
      note("client tasks with no client (put under Unassigned)");
    }
    if (kind === "internal") note("tasks imported as internal");

    const owner = isStaff(t.owner_id) ?? isStaff(t.created_by);
    if (!isStaff(t.owner_id))
      note(owner ? "tasks whose owner is the creator (owner not in WebOrbit)" : "tasks with no owner yet");

    let recurrence = "none";
    let next = null;
    const s = series.get(t.id);
    if (s && !(t.recurrence_parent_id && taskIds.has(t.recurrence_parent_id))) {
      if (!RECURRENCE.has(t.recurrence_interval)) note("recurring series with a custom or no interval (not repeated)");
      else if (s.open || (s.last && s.last >= liveSince)) {
        recurrence = t.recurrence_interval;
        next = nextOn(s.next ?? s.last, t.recurrence_every || 1, recurrence, today);
        note("recurring series still repeating");
      } else note("recurring series that had stopped (not repeated)");
    }

    let description = htmlToText(t.description) || null;
    if (t.domain_ids?.length > 1) {
      const others = t.domain_ids.filter((d) => d !== dom);
      description = `${description ? `${description}\n\n` : ""}Other domains (old app): ${others.map((d) => domainName.get(d) || "unknown").join(", ")}`;
    }
    const code = `WO-${t.task_seq}`;
    const codeTaken = codeOwner.has(code) && codeOwner.get(code) !== t.id;
    if (codeTaken) note("task codes already used in WebOrbit (new code given)");
    const status = STATUS.has(t.status) ? t.status : "not_started";
    rows.push({
      id: t.id,
      code: codeTaken ? null : code,
      legacy_code: t.task_code ?? null,
      name: String(t.name ?? "").trim() || "Untitled task",
      description,
      type_name: TYPE_NAME[t.task_type] ?? null,
      category_name: cat,
      kind,
      organization_id: org,
      domain_id: dom,
      internal_project_name: ip,
      project_id: project,
      deliverable_id: deliverable,
      owner_id: owner,
      old_owner: personId(t.owner_id),
      status,
      is_priority: !!t.is_priority,
      scheduled_on: t.scheduled_date,
      billable_minutes: Math.max(0, minutes(t.approved_hours)),
      recurrence,
      recurrence_every: Math.min(365, Math.max(1, t.recurrence_every || 1)),
      recurrence_next_on: next,
      recurrence_parent_id:
        t.recurrence_parent_id && taskIds.has(t.recurrence_parent_id) ? t.recurrence_parent_id : null,
      tags: Array.isArray(t.tags) ? t.tags : [],
      completed_at: status === "completed" ? (t.completed_at ?? t.updated_at) : null,
      created_at: t.created_at,
      created_by: isStaff(t.created_by),
      old_created_by: personId(t.created_by),
      approved_hours: Number(t.approved_hours ?? 0),
    });
  }
  const skipped = rows.filter((r) => !r.owner_id);
  const todo = rows.filter((r) => r.owner_id);
  if (skipped.length) note("tasks skipped (no owner or creator in WebOrbit)", skipped.length);

  // --- Batches -------------------------------------------------------------------------------------------------------
  const old = { logged: 0, billable: 0, overrun: 0 };
  const after = {};
  let first = true;
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    const ids = inList(batch.map((r) => r.id));
    const [assignees, logs, plans, sessions, activity] = await Promise.all([
      read(
        `select planner_task_id, user_id, added_by, added_at from planner_task_assignees where planner_task_id in (${ids})`,
      ),
      read(
        `select planner_task_id, logged_by, log_date, time_spent_hours, notes, created_at from planner_task_daily_logs where planner_task_id in (${ids})`,
      ),
      read(
        `select task_id, plan_date, estimated_hours, created_by, created_at from planner_task_day_plans where task_id in (${ids})`,
      ),
      read(
        `select id, task_id, user_id, started_at, ended_at, ended_reason, created_at from planner_task_time_sessions where task_id in (${ids}) and ended_at is not null`,
      ),
      read(
        `select planner_task_id, actor_id, event_type, from_value, to_value, message, created_at from planner_task_activity where planner_task_id in (${ids}) order by created_at`,
      ),
    ]);
    const owners = new Map(batch.map((r) => [r.id, r.owner_id]));

    // Assignees (staff in WebOrbit only).
    const newAssignees = [];
    for (const a of assignees) {
      const p = isStaff(a.user_id);
      if (!p) {
        note("assignees skipped (person not in WebOrbit)");
        continue;
      }
      newAssignees.push({
        task_id: a.planner_task_id,
        profile_id: p,
        created_at: a.added_at,
        created_by: isStaff(a.added_by),
      });
    }

    // Day logs + day plans -> one row per task, person and day.
    const days = new Map();
    const day = (task, person, date, createdAt) => {
      const k = `${task}|${person}|${date}`;
      if (!days.has(k))
        days.set(k, {
          task_id: task,
          profile_id: person,
          work_date: date,
          planned: 0,
          actual: 0,
          notes: [],
          created_at: createdAt,
        });
      const d = days.get(k);
      if (createdAt < d.created_at) d.created_at = createdAt;
      return d;
    };
    const loggedByTask = new Map();
    for (const l of logs) {
      const m = Number(l.time_spent_hours ?? 0) * MIN_PER_HOUR;
      loggedByTask.set(l.planner_task_id, (loggedByTask.get(l.planner_task_id) ?? 0) + m);
      const p = isStaff(l.logged_by) ?? owners.get(l.planner_task_id);
      if (!isStaff(l.logged_by)) note("time logs put on the task owner (logger not in WebOrbit)");
      const d = day(l.planner_task_id, p, l.log_date, l.created_at);
      d.actual += m;
      const n = String(l.notes ?? "").trim();
      if (n && n !== "Auto-logged by task timer" && !d.notes.includes(n)) d.notes.push(n);
    }
    for (const pl of plans) {
      const p = isStaff(pl.created_by) ?? owners.get(pl.task_id);
      day(pl.task_id, p, pl.plan_date, pl.created_at).planned += Number(pl.estimated_hours ?? 0) * MIN_PER_HOUR;
    }
    const newDays = [];
    for (const d of days.values()) {
      let actual = Math.round(d.actual);
      let planned = Math.round(d.planned);
      if (actual > 1440 || planned > 1440) note("days capped at 24 h");
      actual = Math.min(1440, Math.max(0, actual));
      planned = Math.min(1440, Math.max(0, planned));
      if (!actual && !planned && !d.notes.length) continue;
      newDays.push({ ...d, actual, planned, note: d.notes.join("\n") || null, notes: undefined });
    }
    for (const r of batch) {
      const logged = loggedByTask.get(r.id) ?? 0;
      old.logged += logged;
      old.billable += r.approved_hours * MIN_PER_HOUR;
      // Same rule as task_time_summary: overrun only once billable is set (migration ..._tasks_overrun_needs_billable).
      if (r.billable_minutes > 0) old.overrun += Math.max(0, Math.round(logged) - r.billable_minutes);
    }

    // Timer sessions (history; the time itself is in the day logs).
    const newEntries = [];
    for (const s of sessions) {
      const p = isStaff(s.user_id);
      if (!p) {
        note("timer sessions skipped (person not in WebOrbit)");
        continue;
      }
      newEntries.push({
        id: s.id,
        task_id: s.task_id,
        profile_id: p,
        started_at: s.started_at,
        ended_at: s.ended_at < s.started_at ? s.started_at : s.ended_at,
        auto_stopped: /auto/i.test(s.ended_reason ?? ""),
        created_at: s.created_at,
      });
    }

    const newActivity = activity.map((a) => mapActivity(a, personId, catName)).filter(Boolean);
    note("history events read", activity.length);

    const j = jsonLiteral();
    const sql = `
begin;
create temp table imp_started on commit drop as select now() as at;
${first ? UNASSIGNED_SQL : ""}
insert into public.task_categories (brand_id, name, sort_order)
select 'webstix', x, 200 from jsonb_array_elements_text(${j([...new Set(batch.map((r) => r.category_name).filter(Boolean))])}) x
where not exists (select 1 from public.task_categories c where c.brand_id = 'webstix' and lower(c.name) = lower(x))
on conflict do nothing;
insert into public.task_types (brand_id, name, sort_order)
select 'webstix', x, 200 from jsonb_array_elements_text(${j([...new Set(batch.map((r) => r.type_name).filter(Boolean))])}) x
where not exists (select 1 from public.task_types c where c.brand_id = 'webstix' and lower(c.name) = lower(x))
on conflict do nothing;

create temp table imp_tasks on commit drop as
select x.*, case when x.organization_id = 'unassigned' then ${UNASSIGNED_ID} else x.organization_id::uuid end as org
from jsonb_to_recordset(${j(batch)}) as x(id uuid, code text, legacy_code text, name text, description text,
  type_name text, category_name text, kind text, organization_id text, domain_id uuid, internal_project_name text,
  project_id uuid, deliverable_id uuid, owner_id uuid, old_owner uuid, status text, is_priority boolean, scheduled_on date,
  billable_minutes int, recurrence text, recurrence_every int, recurrence_next_on date, recurrence_parent_id uuid,
  tags text[], completed_at timestamptz, created_at timestamptz, created_by uuid, old_created_by uuid);

create temp table imp_new (id uuid primary key) on commit drop;
with ins as (
  insert into public.tasks (id, brand_id, code, legacy_code, name, description, type_id, category_id, kind,
    organization_id, domain_id, internal_project_id, project_id, deliverable_id, owner_id, status, is_priority,
    scheduled_on, billable_minutes, billable_set_at, recurrence, recurrence_every, recurrence_next_on,
    recurrence_parent_id, tags, created_at, created_by)
  select x.id, 'webstix', coalesce(x.code, 'WO-' || nextval('public.tasks_code_seq')), x.legacy_code, x.name, x.description,
    (select t.id from public.task_types t where t.brand_id = 'webstix' and lower(t.name) = lower(x.type_name)),
    (select c.id from public.task_categories c where c.brand_id = 'webstix' and lower(c.name) = lower(x.category_name)),
    x.kind, case when x.kind = 'client' then x.org end, x.domain_id,
    case when x.kind = 'internal' then (select p.id from public.internal_projects p
      where p.brand_id = 'webstix' and lower(p.name) = lower(x.internal_project_name)) end,
    x.project_id, x.deliverable_id, x.owner_id, x.status, x.is_priority, x.scheduled_on, x.billable_minutes,
    case when x.billable_minutes > 0 then x.created_at end,
    x.recurrence, x.recurrence_every, x.recurrence_next_on,
    case when exists (select 1 from public.tasks p where p.id = x.recurrence_parent_id) then x.recurrence_parent_id end,
    coalesce(x.tags, '{}'), x.created_at, x.created_by
  from imp_tasks x
  on conflict (id) do nothing
  returning id)
insert into imp_new select id from ins;

-- Keep the old completion time (the insert stamps now()).
update public.tasks t set completed_at = x.completed_at
from imp_tasks x
where t.id = x.id and t.id in (select id from imp_new) and t.status = 'completed' and x.completed_at is not null;

insert into public.task_assignees (task_id, profile_id, created_at, created_by)
select x.task_id, x.profile_id, x.created_at, x.created_by
from jsonb_to_recordset(${j(newAssignees)}) as x(task_id uuid, profile_id uuid, created_at timestamptz, created_by uuid)
where exists (select 1 from public.tasks t where t.id = x.task_id)
on conflict do nothing;

insert into public.task_day_logs (brand_id, task_id, profile_id, work_date, planned_minutes, actual_minutes, note, created_at, created_by)
select 'webstix', x.task_id, x.profile_id, x.work_date, x.planned, x.actual, x.note, x.created_at, x.profile_id
from jsonb_to_recordset(${j(newDays)}) as x(task_id uuid, profile_id uuid, work_date date, planned int, actual int,
  note text, created_at timestamptz)
where exists (select 1 from public.tasks t where t.id = x.task_id)
on conflict (task_id, profile_id, work_date) do nothing;

insert into public.task_time_entries (id, brand_id, task_id, profile_id, started_at, ended_at, minutes, work_date, source,
  auto_stopped, created_at, created_by)
select x.id, 'webstix', x.task_id, x.profile_id, x.started_at, x.ended_at,
  round(extract(epoch from (x.ended_at - x.started_at)) / 60)::int,
  (x.started_at at time zone coalesce((select p.timezone from public.profiles p where p.id = x.profile_id), 'UTC'))::date,
  'timer', x.auto_stopped, x.created_at, x.profile_id
from jsonb_to_recordset(${j(newEntries)}) as x(id uuid, task_id uuid, profile_id uuid, started_at timestamptz,
  ended_at timestamptz, auto_stopped boolean, created_at timestamptz)
where exists (select 1 from public.tasks t where t.id = x.task_id)
on conflict (id) do nothing;

-- History: the triggers stamped the import time; for new tasks, use the old history with its dates instead.
delete from public.task_activity a
where a.created_at >= (select at from imp_started) and a.task_id in (select id from imp_tasks);
insert into public.task_activity (brand_id, task_id, actor_id, event, from_value, to_value, created_at)
select 'webstix', x.task_id,
  case when exists (select 1 from public.profiles p where p.id = x.actor) then x.actor end,
  x.event,
  case when x.event = 'category_changed'
       then to_jsonb((select c.id from public.task_categories c where c.brand_id = 'webstix' and lower(c.name) = lower(x.cat_from)))
       else x.from_value end,
  case when x.event = 'category_changed'
       then to_jsonb((select c.id from public.task_categories c where c.brand_id = 'webstix' and lower(c.name) = lower(x.cat_to)))
       else x.to_value end,
  x.created_at
from jsonb_to_recordset(${j(newActivity)}) as x(task_id uuid, actor uuid, event text, from_value jsonb, to_value jsonb,
  cat_from text, cat_to text, created_at timestamptz)
where x.task_id in (select id from imp_new);

-- Re-runs: people imported since the last run take their place.
update public.tasks t set owner_id = x.old_owner
from imp_tasks x
where t.id = x.id and t.owner_id is distinct from x.old_owner and t.owner_id = x.owner_id and x.old_owner is not null
  and x.owner_id is distinct from x.old_owner
  and exists (select 1 from public.profiles p where p.id = x.old_owner and p.kind = 'staff');
update public.tasks t set created_by = x.old_created_by
from imp_tasks x
where t.id = x.id and t.created_by is null and x.old_created_by is not null
  and exists (select 1 from public.profiles p where p.id = x.old_created_by);
-- The owner change above logs an event dated now; it is an import fix, not history.
delete from public.task_activity a
where a.created_at >= (select at from imp_started) and a.task_id in (select id from imp_tasks) and a.event = 'owner_changed';

select
  (select count(*) from public.tasks where id in (select id from imp_tasks))::int as tasks,
  (select count(*) from imp_new)::int as tasks_new,
  (select count(*) from public.tasks where id in (select id from imp_tasks) and kind = 'internal')::int as internal,
  (select count(*) from public.tasks where id in (select id from imp_tasks) and organization_id = ${UNASSIGNED_ID})::int as unassigned,
  (select count(*) from public.tasks where id in (select id from imp_tasks) and project_id is not null)::int as with_project,
  (select count(*) from public.tasks where id in (select id from imp_tasks) and category_id is null)::int as no_task_type,
  (select count(*) from public.tasks where id in (select id from imp_tasks) and recurrence <> 'none')::int as repeating,
  (select count(*) from public.task_assignees where task_id in (select id from imp_tasks))::int as assignees,
  (select count(*) from public.task_day_logs where task_id in (select id from imp_tasks))::int as day_logs,
  (select count(*) from public.task_time_entries where task_id in (select id from imp_tasks))::int as timer_entries,
  (select count(*) from public.task_activity where task_id in (select id from imp_tasks))::int as history,
  (select coalesce(sum(total_minutes), 0) from public.task_time_summary where task_id in (select id from imp_tasks))::bigint as logged_minutes,
  (select coalesce(sum(billable_minutes), 0) from public.tasks where id in (select id from imp_tasks))::bigint as billable_minutes,
  (select coalesce(sum(overrun_minutes), 0) from public.task_time_summary where task_id in (select id from imp_tasks))::bigint as overrun_minutes;
${apply ? "commit;" : "rollback;"}`;
    const res = await write(sql);
    add(after, Array.isArray(res) ? res[0] : res);
    first = false;
    console.log(`  batch ${i / BATCH + 1}: ${batch.length} tasks · ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }

  // --- Late working sessions ---------------------------------------------------------------------------------------
  const late = await read(`select * from late_working_sessions`);
  const lateItems = await read(`select * from late_working_tasks`);
  const newLate = [];
  for (const s of late) {
    const p = isStaff(s.user_id);
    if (!p) {
      note("late-work sessions skipped (person not in WebOrbit)");
      continue;
    }
    const est = minutes(s.estimated_hours);
    if (est < 1 || est > 720) note("late-work estimates clamped to 1 min–12 h");
    newLate.push({
      id: s.id,
      profile_id: p,
      work_date: s.work_date,
      estimated_minutes: Math.min(720, Math.max(1, est)),
      note: s.note || null,
      started_at: s.start_time ?? s.created_at,
      ended_at: s.actual_end_time,
      closing_note: s.closing_note || null,
      status: s.status === "active" && !s.actual_end_time ? "active" : "completed",
      created_at: s.created_at,
    });
  }
  const j = jsonLiteral();
  const lateRes = await write(`
begin;
insert into public.late_work_sessions (id, brand_id, profile_id, work_date, estimated_minutes, note, started_at, ended_at,
  closing_note, status, created_at, created_by)
select x.id, 'webstix', x.profile_id, x.work_date, x.estimated_minutes, x.note, x.started_at,
  case when x.ended_at < x.started_at then x.started_at else x.ended_at end, x.closing_note, x.status, x.created_at, x.profile_id
from jsonb_to_recordset(${j(newLate)}) as x(id uuid, profile_id uuid, work_date date, estimated_minutes int, note text,
  started_at timestamptz, ended_at timestamptz, closing_note text, status text, created_at timestamptz)
where x.status = 'completed' or not exists (select 1 from public.late_work_sessions s where s.profile_id = x.profile_id and s.status = 'active')
on conflict (id) do nothing;
insert into public.late_work_items (id, brand_id, session_id, title, done, position, created_at)
select x.id, 'webstix', x.session_id, x.title, x.completed, x.position, x.created_at
from jsonb_to_recordset(${j(lateItems)}) as x(id uuid, session_id uuid, title text, completed boolean, position int, created_at timestamptz)
where exists (select 1 from public.late_work_sessions s where s.id = x.session_id) and length(trim(coalesce(x.title, ''))) > 0
on conflict (id) do nothing;
select (select count(*) from public.late_work_sessions where id in (${inList(newLate.map((s) => s.id))}))::int as late_sessions;
${apply ? "commit;" : "rollback;"}`);
  add(after, Array.isArray(lateRes) ? lateRes[0] : lateRes);

  // --- Code sequence continues after the highest old number ----------------------------------------------------------
  if (apply) {
    const max = Math.max(0, ...tasks.map((t) => Number(t.task_seq ?? 0)));
    await write(
      `select setval('public.tasks_code_seq', greatest((select last_value from public.tasks_code_seq), ${max}))`,
    );
  }

  console.log(`import: ${apply ? "APPLIED" : "DRY RUN (rolled back)"} · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log("read from the snapshot:", {
    tasks: tasks.length,
    late_sessions: late.length,
    late_items: lateItems.length,
  });
  console.log("in WebOrbit after the run:", after);
  console.log("hours, old app vs WebOrbit:", {
    logged: [hours(old.logged), hours(after.logged_minutes)],
    billable: [hours(old.billable), hours(after.billable_minutes)],
    overrun: [hours(old.overrun), hours(after.overrun_minutes)],
  });
  console.log("check report:", report);
}

main().catch((e) => die(e.message));
