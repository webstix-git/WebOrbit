import { supabase } from "@/platform/supabase";
import { unwrap } from "@/platform/data/use-query";

export type ProjectType = "website_quick" | "website_regular" | "seo" | "internal";
export type DeliverableStatus = "not_started" | "in_progress" | "waiting" | "completed";
export type Approval = "none" | "requested" | "approved" | "changes_requested";
export type Visibility = "client" | "team";

export interface ProjectStatus {
  id: string;
  brand_id: string;
  name: string;
  color: string;
  sort_order: number;
  is_closed: boolean;
  is_default: boolean;
  is_active: boolean;
}
export interface Stage {
  id: string;
  brand_id: string;
  name: string;
  color: string;
  sort_order: number;
  client_visible: boolean;
  on_timeline: boolean;
  is_active: boolean;
}
export interface TemplateItem {
  id: string;
  template_id: string;
  stage_id: string | null;
  name: string;
  description: string | null;
  estimate_minutes: number;
  visibility: Visibility;
  needs_approval: boolean;
  sort_order: number;
}
export interface Template {
  id: string;
  brand_id: string;
  name: string;
  description: string | null;
  type: ProjectType | null;
  is_default: boolean;
  is_active: boolean;
  project_template_items: TemplateItem[];
}
export interface Member {
  id: string;
  profile_id: string | null;
  contact_id: string | null;
  is_owner: boolean;
  notify_on_comments: boolean;
}
export interface Project {
  id: string;
  brand_id: string;
  market_id: string | null;
  code: string;
  name: string;
  description: string | null;
  type: ProjectType;
  organization_id: string | null;
  status_id: string | null;
  template_id: string | null;
  sales_rep_id: string | null;
  estimate_low_minutes: number | null;
  estimate_high_minutes: number | null;
  start_on: string | null;
  target_on: string | null;
  next_step_text: string | null;
  next_step_owner_id: string | null;
  next_step_due_on: string | null;
  completed_at: string | null;
  deleted_at: string | null;
  created_at: string;
  created_by: string | null;
  project_members: Member[];
}
export interface Deliverable {
  id: string;
  project_id: string;
  stage_id: string | null;
  name: string;
  description: string | null;
  status: DeliverableStatus;
  assignee_id: string | null;
  due_on: string | null;
  estimate_minutes: number;
  visibility: Visibility;
  needs_approval: boolean;
  approval: Approval;
  approval_note: string | null;
  approval_by: string | null;
  approval_at: string | null;
  sort_order: number;
  completed_at: string | null;
}
export interface Summary {
  project_id: string;
  logged_minutes: number;
  estimate_minutes: number;
  deliverables_total: number;
  deliverables_done: number;
  stage_id: string | null;
  last_activity_at: string | null;
}
export interface DeliverableHours {
  deliverable_id: string | null;
  logged_minutes: number;
  task_count: number;
}
export interface Comment {
  id: string;
  deliverable_id: string;
  /** Null on comments imported from the old app whose author is not in WebOrbit (see legacy_author). */
  author_id: string | null;
  /** Imported comments: the old author's name when they are not a WebOrbit person. */
  legacy_author: string | null;
  /** "email" when it arrived as an email reply. */
  source: "app" | "email";
  body: string;
  visibility: Visibility;
  created_at: string;
}
export interface Activity {
  id: number;
  deliverable_id: string | null;
  actor_id: string | null;
  event: string;
  from_value: unknown;
  to_value: unknown;
  created_at: string;
}
export interface LinkedTask {
  id: string;
  code: string;
  name: string;
  status: string;
  owner_id: string;
  deliverable_id: string | null;
}
export interface Option {
  id: string;
  name: string;
  organization_id?: string | null;
}
export interface Person {
  id: string;
  name: string;
}

/** What the project form edits. Owners and members are staff; client contacts are added on the Members tab. */
export interface ProjectInput {
  name: string;
  description: string | null;
  type: ProjectType;
  organization_id: string | null;
  status_id: string | null;
  sales_rep_id: string | null;
  estimate_low_minutes: number | null;
  estimate_high_minutes: number | null;
  start_on: string | null;
  target_on: string | null;
  next_step_text: string | null;
  next_step_owner_id: string | null;
  next_step_due_on: string | null;
  owners: string[];
  members: string[];
}
export type DeliverableInput = Pick<
  Deliverable,
  | "stage_id"
  | "name"
  | "description"
  | "status"
  | "assignee_id"
  | "due_on"
  | "estimate_minutes"
  | "visibility"
  | "needs_approval"
>;
export type TemplateItemInput = Omit<TemplateItem, "id" | "template_id">;

const PROJECT_COLS =
  "id, brand_id, market_id, code, name, description, type, organization_id, status_id, template_id, sales_rep_id, " +
  "estimate_low_minutes, estimate_high_minutes, start_on, target_on, next_step_text, next_step_owner_id, " +
  "next_step_due_on, completed_at, deleted_at, created_at, created_by, " +
  "project_members(id, profile_id, contact_id, is_owner, notify_on_comments)";
const DELIVERABLE_COLS =
  "id, project_id, stage_id, name, description, status, assignee_id, due_on, estimate_minutes, visibility, " +
  "needs_approval, approval, approval_note, approval_by, approval_at, sort_order, completed_at";
const STATUS_COLS = "id, brand_id, name, color, sort_order, is_closed, is_default, is_active";
const STAGE_COLS = "id, brand_id, name, color, sort_order, client_visible, on_timeline, is_active";
const ITEM_COLS =
  "id, template_id, stage_id, name, description, estimate_minutes, visibility, needs_approval, sort_order";

type Res = { error: { message: string } | null };
const done = async (q: PromiseLike<Res>) => {
  const res = await q;
  if (res.error) throw new Error(res.error.message);
};
/** An update RLS does not allow changes no rows and returns no error: say so. */
const changed = async (q: PromiseLike<Res & { data: unknown[] | null }>, what = "this project") => {
  const res = await q;
  if (res.error) throw new Error(res.error.message);
  if (!res.data?.length) throw new Error(`You can't change ${what}.`);
};

function projectRow(input: ProjectInput) {
  const { owners: _o, members: _m, ...row } = input;
  return {
    ...row,
    name: row.name.trim(),
    description: row.description?.trim() || null,
    next_step_text: row.next_step_text?.trim() || null,
    organization_id: row.type === "internal" ? null : row.organization_id,
  };
}

/** Bring staff members in line with the form (owners are members with is_owner). */
async function syncStaff(projectId: string, input: ProjectInput, current: Member[]) {
  const wanted = new Map<string, boolean>();
  for (const id of input.members) wanted.set(id, false);
  for (const id of input.owners) wanted.set(id, true);
  const staff = current.filter((m) => m.profile_id);
  const upsert = [...wanted].filter(([id, owner]) => {
    const now = staff.find((m) => m.profile_id === id);
    return !now || now.is_owner !== owner;
  });
  const remove = staff.filter((m) => !wanted.has(m.profile_id!)).map((m) => m.id);
  if (upsert.length)
    await done(
      supabase.from("project_members").upsert(
        upsert.map(([profile_id, is_owner]) => ({ project_id: projectId, profile_id, is_owner })),
        { onConflict: "project_id,profile_id" },
      ),
    );
  if (remove.length) await done(supabase.from("project_members").delete().in("id", remove));
}

export const api = {
  projects: () =>
    supabase
      .from("projects")
      .select(PROJECT_COLS)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(5000)
      .then(unwrap) as unknown as Promise<Project[]>,
  project: async (id: string) => {
    const row = (await supabase
      .from("projects")
      .select(PROJECT_COLS)
      .eq("id", id)
      .maybeSingle()
      .then(unwrap)) as unknown;
    if (!row) throw new Error("This project does not exist, or it is not shared with you.");
    return row as Project;
  },
  summaries: (ids?: string[]) =>
    supabase.rpc("project_summary", ids ? { p_ids: ids } : {}).then(unwrap) as Promise<Summary[]>,
  create: async (input: ProjectInput, templateId: string | null) => {
    const { id } = (await supabase
      .from("projects")
      .insert({ ...projectRow(input), template_id: templateId })
      .select("id")
      .single()
      .then(unwrap)) as { id: string };
    await syncStaff(id, input, []);
    if (templateId) await done(supabase.rpc("project_apply_template", { p_project: id, p_template: templateId }));
    return { id };
  },
  update: async (id: string, input: ProjectInput, members: Member[]) => {
    await changed(supabase.from("projects").update(projectRow(input)).eq("id", id).select("id"));
    await syncStaff(id, input, members);
  },
  setStatus: (id: string, status_id: string) =>
    changed(supabase.from("projects").update({ status_id }).eq("id", id).select("id")),
  remove: (id: string) =>
    changed(supabase.from("projects").update({ deleted_at: new Date().toISOString() }).eq("id", id).select("id")),

  addContact: (projectId: string, contactId: string) =>
    done(supabase.from("project_members").insert({ project_id: projectId, contact_id: contactId })),
  setNotify: (memberId: string, notify: boolean) =>
    done(supabase.from("project_members").update({ notify_on_comments: notify }).eq("id", memberId)),
  removeMember: (memberId: string) => done(supabase.from("project_members").delete().eq("id", memberId)),

  deliverables: (projectId: string) =>
    supabase
      .from("deliverables")
      .select(DELIVERABLE_COLS)
      .eq("project_id", projectId)
      .is("deleted_at", null)
      .order("sort_order")
      .order("created_at")
      .then(unwrap) as Promise<Deliverable[]>,
  saveDeliverable: async (projectId: string, id: string | null, input: DeliverableInput) => {
    const row = { ...input, name: input.name.trim(), description: input.description?.trim() || null };
    if (id) return changed(supabase.from("deliverables").update(row).eq("id", id).select("id"), "this deliverable");
    return done(supabase.from("deliverables").insert({ ...row, project_id: projectId }));
  },
  setDeliverableStatus: (id: string, status: DeliverableStatus) =>
    changed(supabase.from("deliverables").update({ status }).eq("id", id).select("id"), "this deliverable"),
  removeDeliverable: (id: string) => done(supabase.from("deliverables").delete().eq("id", id)),
  requestApproval: (id: string) => done(supabase.rpc("deliverable_request_approval", { p_deliverable: id })),
  decide: (id: string, decision: "approved" | "changes_requested", note: string | null) =>
    done(supabase.rpc("deliverable_decide", { p_deliverable: id, p_decision: decision, p_note: note })),
  deliverableHours: (projectId: string) =>
    supabase.rpc("deliverable_hours", { p_project: projectId }).then(unwrap) as Promise<DeliverableHours[]>,
  /** Tasks & Time tasks linked to the project (RLS shows the ones you can see). */
  tasks: (projectId: string) =>
    supabase
      .from("tasks")
      .select("id, code, name, status, owner_id, deliverable_id")
      .eq("project_id", projectId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .then(unwrap) as Promise<LinkedTask[]>,

  comments: (deliverableId: string) =>
    supabase
      .from("deliverable_comments")
      .select("id, deliverable_id, author_id, legacy_author, source, body, visibility, created_at")
      .eq("deliverable_id", deliverableId)
      .order("created_at")
      .then(unwrap) as Promise<Comment[]>,
  addComment: (deliverableId: string, body: string, visibility: Visibility) =>
    done(
      supabase.from("deliverable_comments").insert({ deliverable_id: deliverableId, body: body.trim(), visibility }),
    ),
  removeComment: (id: string) => done(supabase.from("deliverable_comments").delete().eq("id", id)),
  activity: (projectId: string) =>
    supabase
      .from("project_activity")
      .select("id, deliverable_id, actor_id, event, from_value, to_value, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .limit(300)
      .then(unwrap) as Promise<Activity[]>,

  statuses: () =>
    supabase.from("project_statuses").select(STATUS_COLS).order("sort_order").order("name").then(unwrap) as Promise<
      ProjectStatus[]
    >,
  stages: () =>
    supabase.from("project_stages").select(STAGE_COLS).order("sort_order").order("name").then(unwrap) as Promise<
      Stage[]
    >,
  saveStatus: async (id: string | null, input: Omit<ProjectStatus, "id">) => {
    // One default per company: clear the old one first.
    if (input.is_default)
      await done(
        supabase
          .from("project_statuses")
          .update({ is_default: false })
          .eq("brand_id", input.brand_id)
          .eq("is_default", true)
          .neq("id", id ?? "00000000-0000-0000-0000-000000000000"),
      );
    await done(
      id
        ? supabase.from("project_statuses").update(input).eq("id", id)
        : supabase.from("project_statuses").insert(input),
    );
  },
  removeStatus: (id: string) => done(supabase.from("project_statuses").delete().eq("id", id)),
  saveStage: (id: string | null, input: Omit<Stage, "id">) =>
    done(
      id ? supabase.from("project_stages").update(input).eq("id", id) : supabase.from("project_stages").insert(input),
    ),
  removeStage: (id: string) => done(supabase.from("project_stages").delete().eq("id", id)),

  templates: () =>
    supabase
      .from("project_templates")
      .select(`id, brand_id, name, description, type, is_default, is_active, project_template_items(${ITEM_COLS})`)
      .order("name")
      .then(unwrap) as unknown as Promise<Template[]>,
  saveTemplate: async (
    id: string | null,
    input: Pick<Template, "brand_id" | "name" | "description" | "type" | "is_default" | "is_active">,
  ) => {
    const row = { ...input, name: input.name.trim(), description: input.description?.trim() || null };
    // One default per company and type: clear the old one first.
    if (row.is_default && row.type)
      await done(
        supabase
          .from("project_templates")
          .update({ is_default: false })
          .eq("brand_id", row.brand_id)
          .eq("type", row.type)
          .eq("is_default", true)
          .neq("id", id ?? "00000000-0000-0000-0000-000000000000"),
      );
    if (id) {
      await done(supabase.from("project_templates").update(row).eq("id", id));
      return id;
    }
    const res = (await supabase.from("project_templates").insert(row).select("id").single().then(unwrap)) as {
      id: string;
    };
    return res.id;
  },
  removeTemplate: (id: string) => done(supabase.from("project_templates").delete().eq("id", id)),
  saveTemplateItem: (templateId: string, id: string | null, input: TemplateItemInput) => {
    const row = { ...input, name: input.name.trim(), description: input.description?.trim() || null };
    return done(
      id
        ? supabase.from("project_template_items").update(row).eq("id", id)
        : supabase.from("project_template_items").insert({ ...row, template_id: templateId }),
    );
  },
  removeTemplateItem: (id: string) => done(supabase.from("project_template_items").delete().eq("id", id)),

  organizations: () =>
    supabase.from("organization_options").select("id, name").order("name").then(unwrap) as Promise<Option[]>,
  contacts: (organizationId: string) =>
    supabase
      .from("contact_options")
      .select("id, name, organization_id")
      .eq("organization_id", organizationId)
      .order("name")
      .then(unwrap) as Promise<Option[]>,
  /** Staff who can be owners, members, assignees (staff-only screens, so names are fine). */
  people: async () =>
    (
      (await supabase
        .from("profiles")
        .select("id, full_name, display_name")
        .eq("kind", "staff")
        .eq("status", "active")
        .order("full_name")
        .then(unwrap)) as { id: string; full_name: string; display_name: string | null }[]
    ).map((r) => ({ id: r.id, name: r.display_name || r.full_name || "Unnamed" })) as Person[],
};
