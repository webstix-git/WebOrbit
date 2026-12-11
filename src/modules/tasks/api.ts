import { supabase } from "@/platform/supabase";
import { searchTerm } from "./lib";
import { unwrap } from "@/platform/data/use-query";
import type { SettingRow } from "@/platform/settings/resolve";

export type TaskStatus = "not_started" | "in_progress" | "on_hold" | "completed";
export type TaskKind = "client" | "internal";
export type Recurrence = "none" | "daily" | "weekly" | "monthly";

export interface Task {
  id: string;
  code: string;
  legacy_code: string | null;
  name: string;
  description: string | null;
  type_id: string | null;
  category_id: string | null;
  kind: TaskKind;
  organization_id: string | null;
  domain_id: string | null;
  client_service_id: string | null;
  internal_project_id: string | null;
  /** Projects app: the project and deliverable this work is for. */
  project_id: string | null;
  deliverable_id: string | null;
  owner_id: string;
  status: TaskStatus;
  is_priority: boolean;
  scheduled_on: string | null;
  due_on: string | null;
  billable_minutes: number;
  billable_set_by: string | null;
  billable_set_at: string | null;
  recurrence: Recurrence;
  recurrence_every: number;
  recurrence_until: string | null;
  recurrence_parent_id: string | null;
  tags: string[];
  completed_at: string | null;
  deleted_at: string | null;
  created_at: string;
  created_by: string | null;
  task_assignees: { profile_id: string }[];
}

/** Fields the task form edits (billable is edited separately, by managers). */
export interface TaskInput {
  name: string;
  description: string | null;
  type_id: string | null;
  category_id: string | null;
  kind: TaskKind;
  organization_id: string | null;
  domain_id: string | null;
  client_service_id: string | null;
  internal_project_id: string | null;
  project_id: string | null;
  deliverable_id: string | null;
  owner_id: string;
  status: TaskStatus;
  is_priority: boolean;
  scheduled_on: string | null;
  due_on: string | null;
  recurrence: Recurrence;
  recurrence_every: number;
  recurrence_until: string | null;
  assignees: string[];
}

export interface TimeSummary {
  task_id: string;
  billable_minutes: number;
  planned_minutes: number;
  total_minutes: number;
  within_billable_minutes: number;
  overrun_minutes: number;
}
export interface DayLog {
  id: string;
  task_id: string;
  profile_id: string;
  work_date: string;
  planned_minutes: number;
  actual_minutes: number;
  note: string | null;
}
export interface TimeEntry {
  id: string;
  task_id: string;
  profile_id: string;
  started_at: string;
  ended_at: string | null;
  minutes: number | null;
  auto_stopped: boolean;
}
export interface Comment {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
}
export interface Activity {
  id: number;
  actor_id: string | null;
  event: string;
  from_value: unknown;
  to_value: unknown;
  created_at: string;
}
export interface ListItem {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}
export type ListTable = "task_types" | "task_categories" | "internal_projects";
/** What a task type opens on the form: projects shows Project → Deliverable; tickets and seo come later. */
export type TypeLink = "projects" | "tickets" | "seo";
/** A task type (stored in task_categories) and the module it links to. */
export interface TaskTypeItem extends ListItem {
  links_to: TypeLink | null;
}
export interface Person {
  id: string;
  name: string;
  /** In a team I lead (Admin → Teams): I see and manage their work. */
  in_my_team: boolean;
  timezone: string;
}
export interface Option {
  id: string;
  name: string;
  organization_id?: string;
}
/** Projects app pickers (project_options / deliverable_options views). */
export interface ProjectOption {
  id: string;
  name: string;
  organization_id: string | null;
  type: string;
}
export interface DeliverableOption {
  id: string;
  name: string;
  project_id: string;
  stage: string | null;
}
export interface LateSession {
  id: string;
  profile_id: string;
  work_date: string;
  estimated_minutes: number;
  note: string | null;
  started_at: string;
  ended_at: string | null;
  closing_note: string | null;
  status: "active" | "completed";
  late_work_items: LateItem[];
}
export interface LateItem {
  id: string;
  session_id: string;
  task_id: string | null;
  title: string;
  done: boolean;
  position: number;
}

const TASK_COLS =
  "id, code, legacy_code, name, description, type_id, category_id, kind, organization_id, domain_id, client_service_id, " +
  "internal_project_id, project_id, deliverable_id, owner_id, status, is_priority, scheduled_on, due_on, billable_minutes, billable_set_by, " +
  "billable_set_at, recurrence, recurrence_every, recurrence_until, recurrence_parent_id, tags, completed_at, deleted_at, " +
  "created_at, created_by, task_assignees(profile_id)";
const LOG_COLS = "id, task_id, profile_id, work_date, planned_minutes, actual_minutes, note";
const LIST_COLS = "id, name, sort_order, is_active";

type Res = { error: { message: string } | null };
const done = async (q: PromiseLike<Res>) => {
  const res = await q;
  if (res.error) throw new Error(res.error.message);
};

/** Everything the task screens look names up in (one call: tasks_lookups). */
export interface Lookups {
  people: Person[];
  organizations: Option[];
  domains: Option[];
  services: Option[];
  /** Old activity list (General, Bug fix…): no longer on the form, kept for existing tasks and the list filter. */
  types: ListItem[];
  /** Task types (stored as task_categories): Project, Ticket, SEO, Maintenance… with the module each links to. */
  categories: TaskTypeItem[];
  projects: ListItem[];
  /** Projects app: open projects and their deliverables (empty when that app is off). */
  clientProjects: ProjectOption[];
  deliverables: DeliverableOption[];
  settings: SettingRow[];
}

/** Lookups change rarely: kept for a minute per signed-in user, so moving between screens does not re-load them. */
const LOOKUPS_TTL_MS = 60_000;
let lookupsCache: { user: string; at: number; value: Promise<Lookups> } | null = null;
async function loadLookupsCached(): Promise<Lookups> {
  const user = (await supabase.auth.getSession()).data.session?.user.id ?? "";
  if (lookupsCache && lookupsCache.user === user && Date.now() - lookupsCache.at < LOOKUPS_TTL_MS)
    return lookupsCache.value;
  const value = supabase.rpc("tasks_lookups").then(unwrap) as Promise<Lookups>;
  lookupsCache = { user, at: Date.now(), value };
  value.catch(() => (lookupsCache = null));
  return value;
}
/** After Settings changes a list (task types, internal projects…). */
export function invalidateLookups() {
  lookupsCache = null;
}

/** Completed tasks stay on the lists this many days; older ones are found by search. */
export const RECENT_DAYS = 30;
const SUMMARY_CHUNK = 150;
const SEARCH_LIMIT = 200;

/** Time totals for these tasks (asked in small groups, so every task gets its row). */
async function loadSummaries(ids: string[]) {
  const groups: string[][] = [];
  for (let i = 0; i < ids.length; i += SUMMARY_CHUNK) groups.push(ids.slice(i, i + SUMMARY_CHUNK));
  const parts = await Promise.all(
    groups.map(
      (g) =>
        supabase
          .from("task_time_summary")
          .select("task_id, billable_minutes, planned_minutes, total_minutes, within_billable_minutes, overrun_minutes")
          .in("task_id", g)
          .then(unwrap) as Promise<TimeSummary[]>,
    ),
  );
  return parts.flat();
}

function taskRow(input: TaskInput) {
  const { assignees: _a, ...row } = input;
  const client = row.kind === "client";
  return {
    ...row,
    description: row.description?.trim() || null,
    organization_id: client ? row.organization_id : null,
    domain_id: client ? row.domain_id : null,
    client_service_id: client ? row.client_service_id : null,
    internal_project_id: client ? null : row.internal_project_id,
    deliverable_id: row.project_id ? row.deliverable_id : null,
    recurrence_until: row.recurrence === "none" ? null : row.recurrence_until,
  };
}

async function setAssignees(taskId: string, wanted: string[], current: string[]) {
  const add = wanted.filter((p) => !current.includes(p));
  const remove = current.filter((p) => !wanted.includes(p));
  if (add.length)
    await done(supabase.from("task_assignees").insert(add.map((profile_id) => ({ task_id: taskId, profile_id }))));
  if (remove.length)
    await done(supabase.from("task_assignees").delete().eq("task_id", taskId).in("profile_id", remove));
}

export const api = {
  /** Open tasks and the last RECENT_DAYS days (without time totals). */
  tasks: (since?: string) => api.tasksWithSummaries(since).then(([tasks]) => tasks),
  /** Any task (also old, completed ones) whose name or code matches; for the search box. */
  searchTasks: (q: string) => {
    const t = searchTerm(q);
    if (t.length < 3) return Promise.resolve([] as Task[]);
    return supabase
      .from("tasks")
      .select(TASK_COLS)
      .is("deleted_at", null)
      .or(`name.ilike.*${t}*,code.ilike.*${t}*,legacy_code.ilike.*${t}*`)
      .order("scheduled_on", { ascending: false, nullsFirst: false })
      .limit(SEARCH_LIMIT)
      .then(unwrap) as unknown as Promise<Task[]>;
  },
  task: async (id: string) => {
    const row = (await supabase.from("tasks").select(TASK_COLS).eq("id", id).maybeSingle().then(unwrap)) as unknown;
    if (!row) throw new Error("This task does not exist, or it is not shared with you.");
    return row as Task;
  },
  summaries: (ids: string[]) => loadSummaries(ids),
  /** Tasks with their time totals, in one call (tasks_overview): open tasks and the last RECENT_DAYS days. */
  tasksWithSummaries: async (since?: string) => {
    const from = since ?? new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10);
    const rows = (await supabase.rpc("tasks_overview", { p_since: from }).then(unwrap)) as (Task & {
      sum: TimeSummary;
    })[];
    const sums = rows.map((r) => r.sum);
    const tasks = rows.map(({ sum: _s, ...t }) => t as Task);
    return [tasks, sums] as const;
  },
  lookups: () => loadLookupsCached(),
  create: async (input: TaskInput, billableMinutes: number) => {
    const { id } = (await supabase
      .from("tasks")
      .insert({ ...taskRow(input), billable_minutes: billableMinutes })
      .select("id")
      .single()
      .then(unwrap)) as { id: string };
    await setAssignees(id, input.assignees, []);
    return { id };
  },
  update: async (id: string, input: TaskInput, currentAssignees: string[]) => {
    await done(supabase.from("tasks").update(taskRow(input)).eq("id", id));
    await setAssignees(id, input.assignees, currentAssignees);
  },
  setStatus: (id: string, status: TaskStatus) => done(supabase.from("tasks").update({ status }).eq("id", id)),
  setBillable: (id: string, minutes: number) =>
    done(supabase.from("tasks").update({ billable_minutes: minutes }).eq("id", id)),
  remove: (id: string) => done(supabase.from("tasks").update({ deleted_at: new Date().toISOString() }).eq("id", id)),

  dayLogs: (taskId: string) =>
    supabase
      .from("task_day_logs")
      .select(LOG_COLS)
      .eq("task_id", taskId)
      .order("work_date", { ascending: false })
      .then(unwrap) as Promise<DayLog[]>,
  myDayLogs: (profileId: string, date: string) =>
    supabase
      .from("task_day_logs")
      .select(LOG_COLS)
      .eq("profile_id", profileId)
      .eq("work_date", date)
      .then(unwrap) as Promise<DayLog[]>,
  /** Day logs of some people between two dates (plan board, team board). */
  dayLogsRange: (profileIds: string[], from: string, to: string) =>
    supabase
      .from("task_day_logs")
      .select(LOG_COLS)
      .in("profile_id", profileIds)
      .gte("work_date", from)
      .lte("work_date", to)
      .then(unwrap) as Promise<DayLog[]>,
  /** Plan board: move a day's plan to another day (actual time stays). */
  movePlan: (taskId: string, profileId: string, from: string, to: string) =>
    done(supabase.rpc("tasks_move_plan", { p_task: taskId, p_profile: profileId, p_from: from, p_to: to })),
  /** Running timers of some people (team board). RLS shows the ones on tasks you can see. */
  runningTimers: (profileIds: string[]) =>
    supabase
      .from("task_time_entries")
      .select("id, task_id, profile_id, started_at, ended_at, minutes, auto_stopped")
      .in("profile_id", profileIds)
      .is("ended_at", null)
      .then(unwrap) as Promise<TimeEntry[]>,
  /** Plan a day: sets the plan, keeps the actual. */
  planDay: async (taskId: string, profileId: string, date: string, minutes: number) => {
    const existing = (await supabase
      .from("task_day_logs")
      .select("id")
      .eq("task_id", taskId)
      .eq("profile_id", profileId)
      .eq("work_date", date)
      .maybeSingle()
      .then(unwrap)) as { id: string } | null;
    if (existing)
      return done(supabase.from("task_day_logs").update({ planned_minutes: minutes }).eq("id", existing.id));
    return done(
      supabase
        .from("task_day_logs")
        .insert({ task_id: taskId, profile_id: profileId, work_date: date, planned_minutes: minutes }),
    );
  },
  /** Correct a day (manual fix). */
  updateDay: (id: string, patch: { planned_minutes: number; actual_minutes: number; note: string | null }) =>
    done(supabase.from("task_day_logs").update(patch).eq("id", id)),
  removeDay: (id: string) => done(supabase.from("task_day_logs").delete().eq("id", id)),

  runningTimer: (profileId: string) =>
    supabase
      .from("task_time_entries")
      .select("id, task_id, profile_id, started_at, ended_at, minutes, auto_stopped")
      .eq("profile_id", profileId)
      .is("ended_at", null)
      .maybeSingle()
      .then(unwrap) as Promise<TimeEntry | null>,
  startTimer: (taskId: string) => done(supabase.rpc("tasks_timer_start", { p_task: taskId })),
  stopTimer: async () => {
    const res = await supabase.rpc("tasks_timer_stop");
    return unwrap(res) as number;
  },

  comments: (taskId: string) =>
    supabase
      .from("task_comments")
      .select("id, author_id, body, created_at")
      .eq("task_id", taskId)
      .order("created_at")
      .then(unwrap) as Promise<Comment[]>,
  addComment: (taskId: string, body: string) =>
    done(supabase.from("task_comments").insert({ task_id: taskId, body: body.trim() })),
  removeComment: (id: string) => done(supabase.from("task_comments").delete().eq("id", id)),
  activity: (taskId: string) =>
    supabase
      .from("task_activity")
      .select("id, actor_id, event, from_value, to_value, created_at")
      .eq("task_id", taskId)
      .order("created_at", { ascending: false })
      .limit(200)
      .then(unwrap) as Promise<Activity[]>,

  list: (table: ListTable) =>
    supabase.from(table).select(LIST_COLS).order("sort_order").order("name").then(unwrap) as Promise<ListItem[]>,
  saveListItem: (table: ListTable, id: string | null, input: Omit<ListItem, "id">) =>
    done(id ? supabase.from(table).update(input).eq("id", id) : supabase.from(table).insert(input)),
  /** Task types (task_categories) with the module each links to. */
  taskTypes: () =>
    supabase
      .from("task_categories")
      .select(`${LIST_COLS}, links_to`)
      .order("sort_order")
      .order("name")
      .then(unwrap) as Promise<TaskTypeItem[]>,
  removeListItem: (table: ListTable, id: string) => done(supabase.from(table).delete().eq("id", id)),

  /** Webstix staff (anyone can be assigned). Staff-only module, so names are fine. */
  people: async () => {
    const [team, res] = await Promise.all([
      supabase.rpc("my_team").then(unwrap) as Promise<string[] | null>,
      supabase
        .from("profiles")
        .select("id, full_name, display_name, timezone")
        .eq("kind", "staff")
        .eq("brand_id", "webstix")
        .eq("status", "active")
        .order("full_name")
        .then(unwrap),
    ]);
    const mine = new Set(team ?? []);
    const rows = res as { id: string; full_name: string; display_name: string | null; timezone: string }[];
    return rows.map((r) => ({
      id: r.id,
      name: r.display_name || r.full_name || "Unnamed",
      in_my_team: mine.has(r.id),
      timezone: r.timezone,
    })) as Person[];
  },
  /** Active teams with their member ids (Team board filter). */
  teams: async () =>
    (
      (await supabase
        .from("teams")
        .select("id, name, team_members(profile_id)")
        .eq("is_active", true)
        .order("name")
        .then(unwrap)) as { id: string; name: string; team_members: { profile_id: string }[] }[]
    ).map((t) => ({ id: t.id, name: t.name, members: t.team_members.map((m) => m.profile_id) })),
  organizations: () =>
    supabase.from("organization_options").select("id, name").order("name").then(unwrap) as Promise<Option[]>,
  domains: () =>
    supabase.from("domain_options").select("id, name, organization_id").order("name").then(unwrap) as Promise<Option[]>,
  /** Open projects (Projects app); empty when that app is off or not shared with you. */
  projectOptions: () =>
    supabase
      .from("project_options")
      .select("id, name, organization_id, type")
      .order("name")
      .then((r) => (r.error ? [] : r.data)) as Promise<ProjectOption[]>,
  deliverableOptions: () =>
    supabase
      .from("deliverable_options")
      .select("id, name, project_id, stage")
      .order("name")
      .then((r) => (r.error ? [] : r.data)) as Promise<DeliverableOption[]>,
  clientServices: () =>
    supabase.from("client_service_options").select("id, name, organization_id").order("name").then(unwrap) as Promise<
      Option[]
    >,

  /** Module settings rows for tasks (resolved with resolveSetting); they come with the lookups. */
  settings: () => loadLookupsCached().then((l) => l.settings),

  lateSessions: () =>
    supabase
      .from("late_work_sessions")
      .select(
        "id, profile_id, work_date, estimated_minutes, note, started_at, ended_at, closing_note, status, " +
          "late_work_items(id, session_id, task_id, title, done, position)",
      )
      .order("started_at", { ascending: false })
      .limit(500)
      .then(unwrap) as unknown as Promise<LateSession[]>,
  startLate: async (
    input: { work_date: string; estimated_minutes: number; note: string | null },
    items: LateDraft[],
  ) => {
    const { id } = (await supabase.from("late_work_sessions").insert(input).select("id").single().then(unwrap)) as {
      id: string;
    };
    if (items.length)
      await done(
        supabase
          .from("late_work_items")
          .insert(items.map((i, position) => ({ session_id: id, title: i.title, task_id: i.task_id, position }))),
      );
  },
  tickLate: (id: string, isDone: boolean) =>
    done(supabase.from("late_work_items").update({ done: isDone }).eq("id", id)),
  endLate: (id: string, closingNote: string | null) =>
    done(
      supabase
        .from("late_work_sessions")
        .update({ status: "completed", ended_at: new Date().toISOString(), closing_note: closingNote })
        .eq("id", id),
    ),
  removeLate: (id: string) => done(supabase.from("late_work_sessions").delete().eq("id", id)),
};

export interface LateDraft {
  title: string;
  task_id: string | null;
}
