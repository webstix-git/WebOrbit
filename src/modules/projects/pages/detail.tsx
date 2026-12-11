import { PersonAvatar } from "@/platform/auth/avatars";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Activity as ActivityIcon,
  Check,
  CheckCircle2,
  Eye,
  Flag,
  FolderKanban,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { scopeOf } from "@/platform/permissions/can";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader, useEditable, ViewFields } from "@/platform/layout/detail-page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm";
import { Switch } from "@/components/ui/switch";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { cn, daysUntil, formatDate, formatShort } from "@/lib/utils";
import {
  api,
  type Activity,
  type Deliverable,
  type DeliverableHours,
  type LinkedTask,
  type Option,
  type Project,
  type Summary,
} from "../api";
import { APPROVAL, byStage, DELIVERABLE_STATUS, emptySummary, hoursState, timeline, toneOf, TYPES } from "../lib";
import { DeliverableSheet } from "./deliverable-sheet";
import { Hours, ProgressBar } from "./list";
import {
  loadLookups,
  type Lookups,
  NextStepFields,
  personName,
  ProjectFields,
  projectProblem,
  projectToInput,
} from "./project-form";

const TABS = ["deliverables", "members", "activity"] as const;

interface Data {
  project: Project;
  lookups: Lookups;
  deliverables: Deliverable[];
  summary: Summary;
  hours: DeliverableHours[];
  tasks: LinkedTask[];
  contacts: Option[];
}

export default function ProjectDetail() {
  const { id = "" } = useParams();
  const q = useQuery(async (): Promise<Data> => {
    const [project, lookups, deliverables, summaries, hours, tasks] = await Promise.all([
      api.project(id),
      loadLookups(),
      api.deliverables(id),
      api.summaries([id]),
      api.deliverableHours(id),
      api.tasks(id),
    ]);
    const contacts = project.organization_id ? await api.contacts(project.organization_id) : [];
    return { project, lookups, deliverables, summary: summaries[0] ?? emptySummary(id), hours, tasks, contacts };
  }, [id]);
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  return <ProjectRecord data={q.data} reload={q.reload} />;
}

function ProjectRecord({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const { project: p, lookups, deliverables, summary, hours, tasks, contacts } = data;
  const { me } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useTabParam(TABS);
  const edit = useEditable(projectToInput(p));
  const [busy, setBusy] = useState(false);
  const [clientView, setClientView] = useState(false);
  const [open, setOpen] = useState<string | "new" | null>(null);
  const canEditPerm = usePermission("projects.edit");
  const canDelete = usePermission("projects.delete");
  // Edit scope "own"/"team": RLS decides; the buttons show for members and creators, or wider scopes.
  const isMember = p.project_members.some((m) => m.profile_id === me!.id) || p.created_by === me!.id;
  const editScope = scopeOf(me, "projects.edit");
  const canEdit = canEditPerm && (isMember || editScope === "all" || editScope === "market" || editScope === "team");

  const stages = lookups.stages.filter((s) => s.brand_id === p.brand_id);
  const status = lookups.statuses.find((s) => s.id === p.status_id);
  const client = lookups.organizations.find((o) => o.id === p.organization_id);
  const shown = clientView ? deliverables.filter((d) => d.visibility === "client") : deliverables;
  const loggedOf = (id: string) => hours.find((h) => h.deliverable_id === id)?.logged_minutes ?? 0;
  const tasksOf = (id: string) => tasks.filter((t) => t.deliverable_id === id);
  const opened = open && open !== "new" ? deliverables.find((d) => d.id === open) : null;

  async function save() {
    const value = edit.draft!;
    const problem = projectProblem(value);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      await api.update(p.id, value, p.project_members);
      toast.success("Project saved.");
      edit.done();
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirm({
      title: "Delete this project?",
      message: `${p.code} "${p.name}" will be hidden. Its tasks and time stay in Tasks & Time.`,
      confirmLabel: "Delete project",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api.remove(p.id);
      toast.success("Project deleted.");
      navigate("..", { relative: "path" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div>
      <RecordHeader
        backTo=".."
        backLabel="Projects"
        title={edit.editing ? `Edit ${p.code}` : p.name}
        badges={
          !edit.editing && (
            <>
              <Badge>{p.code}</Badge>
              {status && <Badge tone={toneOf(status.color)}>{status.name}</Badge>}
            </>
          )
        }
        subtitle={
          !edit.editing && (
            <>
              {TYPES[p.type]}
              {client && (
                <>
                  {" · "}
                  <Link to={`/admin/clients/${client.id}`} className="hover:underline">
                    {client.name}
                  </Link>
                </>
              )}
            </>
          )
        }
        mode={edit.editing ? "edit" : "view"}
        busy={busy}
        canEdit={canEdit && !clientView}
        canDelete={canDelete && !clientView}
        onEdit={edit.start}
        onCancel={edit.cancel}
        onSave={save}
        onDelete={remove}
        extra={
          <Switch
            checked={clientView}
            onChange={setClientView}
            label={
              <span className="inline-flex items-center gap-1">
                <Eye className="size-3.5" />
                Client view
              </span>
            }
          />
        }
      />

      {edit.editing ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Card>
            <CardHeader title="Project details" icon={<FolderKanban className="size-4" />} />
            <div className="p-5">
              <ProjectFields value={edit.draft!} onChange={edit.setDraft} lookups={lookups} brandId={p.brand_id} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Next step" icon={<Flag className="size-4" />} />
            <div className="p-5">
              <NextStepFields value={edit.draft!} onChange={edit.setDraft} lookups={lookups} />
            </div>
          </Card>
        </div>
      ) : (
        <>
          {clientView && (
            <p className="mb-4 rounded-lg bg-sky-50 px-4 py-2 text-sm text-sky-800" data-testid="client-view-note">
              This is what the client will see in the portal: no hours, no team-only deliverables or comments.
            </p>
          )}
          <StatusCard p={p} deliverables={shown} summary={summary} lookups={lookups} clientView={clientView} />
          <Tabs
            items={[
              { value: "deliverables", label: "Deliverables", count: shown.length },
              ...(clientView
                ? []
                : [
                    { value: "members" as const, label: "Members", count: p.project_members.length },
                    { value: "activity" as const, label: "Activity" },
                  ]),
            ]}
            value={clientView ? "deliverables" : tab}
            onChange={setTab}
          />
          {(clientView || tab === "deliverables") && (
            <Card data-testid="deliverables">
              <CardHeader
                title="Deliverables"
                description="Grouped by stage. Open one for details, approval, tasks and comments."
                icon={<CheckCircle2 className="size-4" />}
                action={
                  canEdit &&
                  !clientView && (
                    <Button size="sm" variant="outline" onClick={() => setOpen("new")}>
                      <Plus />
                      Add deliverable
                    </Button>
                  )
                }
              />
              {shown.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-ink-500">No deliverables yet.</p>
              ) : (
                byStage(shown, stages).map((g) => (
                  <div key={g.stage?.id ?? "none"} className="border-b border-ink-100 last:border-0">
                    <p className="bg-ink-50/60 px-5 py-1.5 text-xs font-semibold tracking-wide text-ink-600 uppercase">
                      {g.stage?.name ?? "No stage"}
                    </p>
                    <ul className="divide-y divide-ink-100">
                      {g.items.map((d) => (
                        <DeliverableRow
                          key={d.id}
                          d={d}
                          logged={loggedOf(d.id)}
                          taskCount={tasksOf(d.id).length}
                          assignee={personName(lookups.people, d.assignee_id)}
                          assigneeId={d.assignee_id}
                          clientView={clientView}
                          onOpen={() => setOpen(d.id)}
                        />
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </Card>
          )}
          {!clientView && tab === "members" && (
            <MembersCard p={p} lookups={lookups} contacts={contacts} canEdit={canEdit} reload={reload} />
          )}
          {!clientView && tab === "activity" && (
            <ActivityCard projectId={p.id} lookups={lookups} deliverables={deliverables} />
          )}
        </>
      )}

      {open && (
        <DeliverableSheet
          key={open}
          projectId={p.id}
          organizationId={p.organization_id}
          deliverable={opened ?? null}
          stages={stages}
          people={lookups.people}
          logged={opened ? loggedOf(opened.id) : 0}
          tasks={opened ? tasksOf(opened.id) : []}
          canEdit={canEdit}
          clientView={clientView}
          onClose={() => setOpen(null)}
          onSaved={reload}
        />
      )}
    </div>
  );
}

function StatusCard({
  p,
  deliverables,
  summary,
  lookups,
  clientView,
}: {
  p: Project;
  deliverables: Deliverable[];
  summary: Summary;
  lookups: Lookups;
  clientView: boolean;
}) {
  const stages = lookups.stages.filter((s) => s.brand_id === p.brand_id);
  const steps = timeline(deliverables, stages);
  const done = deliverables.filter((d) => d.status === "completed").length;
  const h = hoursState(summary.logged_minutes, summary.estimate_minutes, p.estimate_high_minutes);
  const nextLate = p.next_step_due_on && daysUntil(p.next_step_due_on) < 0;
  return (
    <Card className="mb-6" data-testid="status-card">
      <div className="space-y-5 p-5">
        {steps.length > 0 && (
          <ol className="flex flex-wrap items-center gap-y-2" aria-label="Stage timeline" data-testid="timeline">
            {steps.map((s, i) => (
              <li key={s.stage.id} className="flex items-center" data-state={s.state}>
                {i > 0 && (
                  <span className={cn("mx-1.5 h-px w-6", s.state === "todo" ? "bg-ink-200" : "bg-brand-400")} />
                )}
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium",
                    s.state === "done" && "bg-brand-50 text-brand-700",
                    s.state === "current" && "bg-brand-600 text-white",
                    s.state === "todo" && "bg-ink-100 text-ink-500",
                  )}
                >
                  {s.state === "done" && <Check className="size-3" />}
                  {s.stage.name}
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="grid gap-5 sm:grid-cols-3">
          <div>
            <p className="text-xs font-medium text-ink-500">Progress</p>
            <div className="mt-1">
              <ProgressBar done={done} total={deliverables.length} />
            </div>
            <p className="mt-1 text-xs text-ink-500">
              {done} of {deliverables.length} deliverables completed
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-ink-500">Next step</p>
            {p.next_step_text ? (
              <>
                <p className="mt-1 text-sm text-ink-900">{p.next_step_text}</p>
                <p className={cn("text-xs text-ink-500", nextLate && "font-medium text-red-600")}>
                  {[
                    personName(lookups.people, p.next_step_owner_id),
                    p.next_step_due_on && `by ${formatDate(p.next_step_due_on)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-ink-400">Not set</p>
            )}
          </div>
          {clientView ? (
            <div>
              <p className="text-xs font-medium text-ink-500">Target launch</p>
              <p className="mt-1 text-sm text-ink-900">{p.target_on ? formatDate(p.target_on) : "—"}</p>
            </div>
          ) : (
            <div data-testid="hours">
              <p className="text-xs font-medium text-ink-500">Hours vs estimate</p>
              <p className="mt-1 text-sm">
                <Hours sum={summary} high={p.estimate_high_minutes} />
              </p>
              <p className="text-xs text-ink-500">
                Deliverables {formatShort(summary.estimate_minutes)}
                {agreed(p.estimate_low_minutes, p.estimate_high_minutes)}
                {h.state === "over" && " · over"}
              </p>
            </div>
          )}
        </div>
        {!clientView && (
          <ViewFields
            className="sm:grid-cols-4"
            items={[
              {
                label: "Owners",
                value: p.project_members
                  .filter((m) => m.is_owner)
                  .map((m) => personName(lookups.people, m.profile_id))
                  .join(", "),
              },
              { label: "Sales rep", value: personName(lookups.people, p.sales_rep_id) },
              { label: "Start", value: p.start_on && formatDate(p.start_on) },
              { label: "Target launch", value: p.target_on && formatDate(p.target_on) },
              { label: "Description", value: p.description, wide: true },
            ]}
          />
        )}
      </div>
    </Card>
  );
}

/** " · agreed 10h–20h", " · agreed up to 20h", " · agreed from 10h", or nothing. */
function agreed(low: number | null, high: number | null): string {
  if (low != null && high != null) return ` · agreed ${formatShort(low)}–${formatShort(high)}`;
  if (high != null) return ` · agreed up to ${formatShort(high)}`;
  if (low != null) return ` · agreed from ${formatShort(low)}`;
  return "";
}

function DeliverableRow({
  d,
  logged,
  taskCount,
  assignee,
  assigneeId,
  clientView,
  onOpen,
}: {
  d: Deliverable;
  logged: number;
  taskCount: number;
  assignee: string;
  assigneeId?: string | null;
  clientView: boolean;
  onOpen: () => void;
}) {
  const approval = APPROVAL[d.approval];
  const late = d.due_on && d.status !== "completed" && daysUntil(d.due_on) < 0;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        data-deliverable={d.name}
        className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-2.5 text-left hover:bg-ink-50 sm:grid-cols-[minmax(0,1fr)_8rem_8rem_6rem_7rem]"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-ink-900">{d.name}</span>
          <span className="flex flex-wrap gap-1">
            {approval && <Badge tone={approval.tone}>{approval.label}</Badge>}
            {d.needs_approval && d.approval === "none" && <Badge>Needs approval</Badge>}
            {d.visibility === "team" && <Badge>Team only</Badge>}
            {!clientView && taskCount > 0 && (
              <span className="text-xs text-ink-500">
                {taskCount} task{taskCount === 1 ? "" : "s"}
              </span>
            )}
          </span>
        </span>
        <span>
          <Badge tone={DELIVERABLE_STATUS[d.status].tone}>{DELIVERABLE_STATUS[d.status].label}</Badge>
        </span>
        <span className="hidden items-center gap-1.5 truncate text-xs text-ink-600 sm:flex">
          {assignee && <PersonAvatar id={assigneeId} name={assignee} size="sm" />}
          {assignee || "—"}
        </span>
        <span className={cn("hidden text-xs text-ink-600 sm:block", late && "font-medium text-red-600")}>
          {d.due_on ? formatDate(d.due_on, { month: "short", day: "2-digit" }) : "—"}
        </span>
        <span className="hidden text-right text-xs text-ink-600 tabular-nums sm:block">
          {clientView
            ? ""
            : `${formatShort(logged)}${d.estimate_minutes ? ` / ${formatShort(d.estimate_minutes)}` : ""}`}
        </span>
      </button>
    </li>
  );
}

function MembersCard({
  p,
  lookups,
  contacts,
  canEdit,
  reload,
}: {
  p: Project;
  lookups: Lookups;
  contacts: Option[];
  canEdit: boolean;
  reload: () => Promise<void>;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [adding, setAdding] = useState("");
  const staff = p.project_members
    .filter((m) => m.profile_id)
    .toSorted((a, b) => Number(b.is_owner) - Number(a.is_owner));
  const clients = p.project_members.filter((m) => m.contact_id);
  const contactName = (id: string | null) => contacts.find((c) => c.id === id)?.name || "Contact";

  async function act(work: () => Promise<void>, ok: string) {
    try {
      await work();
      toast.success(ok);
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2" data-testid="members">
      <Card>
        <CardHeader
          title="Team"
          description="Owners and members (change them with Edit)"
          icon={<Users className="size-4" />}
        />
        <ul className="divide-y divide-ink-100">
          {staff.map((m) => {
            const name = personName(lookups.people, m.profile_id);
            return (
              <li key={m.id} className="flex items-center gap-3 px-5 py-2.5">
                <PersonAvatar id={m.profile_id} name={name} size="sm" />
                <span className="flex-1 text-sm text-ink-900">{name}</span>
                {m.is_owner && <Badge tone="brand">Owner</Badge>}
              </li>
            );
          })}
        </ul>
      </Card>
      {p.organization_id && (
        <Card>
          <CardHeader
            title="Client contacts"
            description="Told about comments and approvals (P3 email)"
            icon={<Users className="size-4" />}
          />
          <ul className="divide-y divide-ink-100">
            {clients.length === 0 && <li className="px-5 py-4 text-sm text-ink-500">No client contacts yet.</li>}
            {clients.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-5 py-2.5">
                <span className="flex-1 text-sm text-ink-900">{contactName(m.contact_id)}</span>
                <Switch
                  checked={m.notify_on_comments}
                  disabled={!canEdit}
                  onChange={(v) => act(() => api.setNotify(m.id, v), v ? "Notifications on." : "Notifications off.")}
                  aria-label={`Notify ${contactName(m.contact_id)}`}
                />
                {canEdit && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove ${contactName(m.contact_id)}`}
                    onClick={async () =>
                      (await confirm({
                        title: "Remove this contact?",
                        message: `${contactName(m.contact_id)} will no longer be a member of this project.`,
                        confirmLabel: "Remove",
                      })) && act(() => api.removeMember(m.id), "Contact removed.")
                    }
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {canEdit && (
            <div className="flex gap-2 border-t border-ink-100 p-4">
              <Combobox
                className="flex-1"
                aria-label="Add a contact"
                placeholder="Add a contact"
                options={contacts
                  .filter((c) => !clients.some((m) => m.contact_id === c.id))
                  .map((c) => ({ value: c.id, label: c.name || "Unnamed" }))}
                value={adding}
                onChange={setAdding}
                emptyText="No more contacts for this client"
              />
              <Button
                variant="outline"
                disabled={!adding}
                onClick={() => act(() => api.addContact(p.id, adding), "Contact added.").then(() => setAdding(""))}
              >
                Add
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

const EVENT: Record<string, string> = {
  created: "created the project",
  status: "changed the status",
  next_step: "set the next step",
  deleted: "deleted the project",
  restored: "restored the project",
  deliverable_added: "added a deliverable",
  deliverable_status: "changed a deliverable's status",
  deliverable_assignee: "changed a deliverable's assignee",
  approval_requested: "asked the client for approval",
  approval_approved: "recorded an approval",
  approval_changes_requested: "recorded changes requested",
  comment_added: "commented",
};

const label = (x: unknown) =>
  typeof x === "string" ? (DELIVERABLE_STATUS[x as Deliverable["status"]]?.label ?? x) : "";

function describe(a: Activity): string {
  if (a.event === "status" || a.event === "deliverable_status") return `${label(a.from_value)} → ${label(a.to_value)}`;
  if (a.event === "next_step") return String((a.to_value as { text?: string } | null)?.text ?? "");
  if (a.event.startsWith("approval_") && typeof a.to_value === "string") return `“${a.to_value}”`;
  if (a.event === "deliverable_added" || a.event === "created")
    return String((a.to_value as { name?: string } | null)?.name ?? "");
  return "";
}

function ActivityCard({
  projectId,
  lookups,
  deliverables,
}: {
  projectId: string;
  lookups: Lookups;
  deliverables: Deliverable[];
}) {
  const { me } = useAuth();
  const q = useQuery(() => api.activity(projectId), [projectId]);
  return (
    <Card data-testid="activity">
      <CardHeader title="Activity" icon={<ActivityIcon className="size-4" />} />
      {q.error && <ErrorNote error={q.error} />}
      <ul className="divide-y divide-ink-100">
        {(q.data ?? []).map((a) => {
          const d = deliverables.find((x) => x.id === a.deliverable_id);
          const detail = describe(a);
          return (
            <li key={a.id} className="px-5 py-2.5 text-sm">
              <span className="font-medium text-ink-900">{personName(lookups.people, a.actor_id) || "System"}</span>{" "}
              <span className="text-ink-700">{EVENT[a.event] ?? a.event}</span>
              {d && <span className="text-ink-700"> · {d.name}</span>}
              {detail && <span className="text-ink-500"> · {detail}</span>}
              <span className="block text-xs text-ink-400">
                {new Date(a.created_at).toLocaleString("en-US", {
                  timeZone: me!.timezone,
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </span>
            </li>
          );
        })}
        {q.data?.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-500">Nothing yet.</li>}
      </ul>
    </Card>
  );
}
