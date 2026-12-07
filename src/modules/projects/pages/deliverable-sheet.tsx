import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, MessageSquare, Plus, Send, Trash2, Undo2 } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { ViewFields } from "@/platform/layout/detail-page";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm";
import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { RadioGroup } from "@/components/ui/radio-group";
import { Segmented } from "@/components/ui/field";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { formatDate, formatShort } from "@/lib/utils";
import {
  api,
  type Deliverable,
  type DeliverableInput,
  type DeliverableStatus,
  type LinkedTask,
  type Person,
  type Stage,
  type Visibility,
} from "../api";
import { APPROVAL, DELIVERABLE_STATUS, hoursToMinutes, minutesToHours } from "../lib";
import { personName } from "./project-form";

const blank = (stageId: string | null): DeliverableInput => ({
  stage_id: stageId,
  name: "",
  description: "",
  status: "not_started",
  assignee_id: null,
  due_on: null,
  estimate_minutes: 0,
  visibility: "client",
  needs_approval: false,
});
const toInput = (d: Deliverable): DeliverableInput => ({
  stage_id: d.stage_id,
  name: d.name,
  description: d.description,
  status: d.status,
  assignee_id: d.assignee_id,
  due_on: d.due_on,
  estimate_minutes: d.estimate_minutes,
  visibility: d.visibility,
  needs_approval: d.needs_approval,
});

/**
 * A deliverable in a side panel (a child item: UI standard 4). View: details, approval, linked tasks, comments.
 * `deliverable` null = new. `clientView` hides what the client would not see.
 */
export function DeliverableSheet({
  projectId,
  organizationId,
  deliverable,
  stages,
  people,
  logged,
  tasks,
  canEdit,
  clientView,
  onClose,
  onSaved,
}: {
  projectId: string;
  organizationId: string | null;
  deliverable: Deliverable | null;
  stages: Stage[];
  people: Person[];
  logged: number;
  tasks: LinkedTask[];
  canEdit: boolean;
  clientView: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<DeliverableInput | null>(() =>
    deliverable ? null : blank(stages[0]?.id ?? null),
  );
  const [estimate, setEstimate] = useState("");
  const [busy, setBusy] = useState(false);
  const d = deliverable;

  function startEdit() {
    setDraft(toInput(d!));
    setEstimate(minutesToHours(d!.estimate_minutes));
  }

  async function run(work: () => Promise<void>, ok: string, close = false) {
    setBusy(true);
    try {
      await work();
      toast.success(ok);
      await onSaved();
      if (close) onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const v = draft!;
    if (!v.name.trim()) return toast.error("Give the deliverable a name.");
    const minutes = estimate.trim() ? hoursToMinutes(estimate) : 0;
    if (minutes == null) return toast.error("The estimate must be a number of hours, e.g. 1.5.");
    await run(
      () =>
        api.saveDeliverable(projectId, d?.id ?? null, {
          ...v,
          estimate_minutes: minutes,
          needs_approval: v.visibility === "client" && v.needs_approval,
        }),
      d ? "Deliverable saved." : `Deliverable "${v.name.trim()}" added.`,
      !d,
    );
    if (d) setDraft(null);
  }

  async function remove() {
    if (tasks.length) return toast.error("Move or delete its tasks first: their time belongs to this deliverable.");
    const ok = await confirm({
      title: "Delete this deliverable?",
      message: `"${d!.name}" and its comments will be deleted.`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (ok) await run(() => api.removeDeliverable(d!.id), "Deliverable deleted.", true);
  }

  const title = d ? d.name : "New deliverable";
  const footer = draft ? (
    <>
      <Button variant="ghost" onClick={() => (d ? setDraft(null) : onClose())} disabled={busy}>
        Cancel
      </Button>
      <Button onClick={save} disabled={busy}>
        {d ? "Save changes" : "Add deliverable"}
      </Button>
    </>
  ) : canEdit && !clientView ? (
    <>
      <Button variant="outline" onClick={remove} disabled={busy}>
        <Trash2 />
        Delete
      </Button>
      <Button onClick={startEdit}>Edit</Button>
    </>
  ) : undefined;

  return (
    <Sheet title={title} onClose={onClose} footer={footer}>
      {draft ? (
        <DeliverableFields
          value={draft}
          onChange={setDraft}
          estimate={estimate}
          setEstimate={setEstimate}
          stages={stages}
          people={people}
        />
      ) : (
        d && (
          <>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={DELIVERABLE_STATUS[d.status].tone}>{DELIVERABLE_STATUS[d.status].label}</Badge>
              {APPROVAL[d.approval] && <Badge tone={APPROVAL[d.approval]!.tone}>{APPROVAL[d.approval]!.label}</Badge>}
              {d.visibility === "team" && <Badge>Team only</Badge>}
            </div>
            <ViewFields
              items={[
                { label: "Stage", value: stages.find((s) => s.id === d.stage_id)?.name },
                { label: "Assignee", value: personName(people, d.assignee_id) },
                { label: "Due", value: d.due_on && formatDate(d.due_on) },
                {
                  label: "Hours",
                  value: `${formatShort(logged)} logged${d.estimate_minutes ? ` of ${formatShort(d.estimate_minutes)}` : ""}`,
                  hidden: clientView,
                },
                { label: "Description", value: d.description, wide: true },
              ]}
            />
            {canEdit && !clientView && (
              <QuickStatus
                d={d}
                busy={busy}
                onSet={(s) => run(() => api.setDeliverableStatus(d.id, s), "Status changed.")}
              />
            )}
            {d.needs_approval && (
              <ApprovalBox d={d} people={people} canEdit={canEdit && !clientView} busy={busy} run={run} />
            )}
            {!clientView && <LinkedTasks d={d} tasks={tasks} people={people} organizationId={organizationId} />}
            <Comments deliverableId={d.id} people={people} clientView={clientView} />
          </>
        )
      )}
    </Sheet>
  );
}

function DeliverableFields({
  value,
  onChange,
  estimate,
  setEstimate,
  stages,
  people,
}: {
  value: DeliverableInput;
  onChange: (v: DeliverableInput) => void;
  estimate: string;
  setEstimate: (v: string) => void;
  stages: Stage[];
  people: Person[];
}) {
  const set = <K extends keyof DeliverableInput>(k: K, v: DeliverableInput[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="space-y-4">
      <FormField label="Name" htmlFor="dl-name">
        <Input id="dl-name" value={value.name} onChange={(e) => set("name", e.target.value)} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Stage" htmlFor="dl-stage">
          <Combobox
            id="dl-stage"
            options={stages
              .filter((s) => s.is_active || s.id === value.stage_id)
              .map((s) => ({ value: s.id, label: s.name }))}
            value={value.stage_id ?? ""}
            onChange={(v) => set("stage_id", v || null)}
          />
        </FormField>
        <FormField label="Status" htmlFor="dl-status">
          <Combobox
            id="dl-status"
            clearable={false}
            options={(Object.keys(DELIVERABLE_STATUS) as DeliverableStatus[]).map((s) => ({
              value: s,
              label: DELIVERABLE_STATUS[s].label,
            }))}
            value={value.status}
            onChange={(v) => set("status", v as DeliverableStatus)}
          />
        </FormField>
        <FormField label="Assignee" htmlFor="dl-assignee">
          <Combobox
            id="dl-assignee"
            options={people.map((p) => ({ value: p.id, label: p.name }))}
            value={value.assignee_id ?? ""}
            onChange={(v) => set("assignee_id", v || null)}
          />
        </FormField>
        <FormField label="Due" htmlFor="dl-due">
          <Input
            id="dl-due"
            type="date"
            value={value.due_on ?? ""}
            onChange={(e) => set("due_on", e.target.value || null)}
          />
        </FormField>
        <FormField label="Estimate (hours)" htmlFor="dl-estimate">
          <Input id="dl-estimate" inputMode="decimal" value={estimate} onChange={(e) => setEstimate(e.target.value)} />
        </FormField>
      </div>
      <FormField label="Who sees it">
        <RadioGroup
          name="dl-visibility"
          value={value.visibility}
          onChange={(v) => set("visibility", v)}
          options={[
            { value: "client", label: "Client and team" },
            { value: "team", label: "Team only" },
          ]}
        />
      </FormField>
      <Switch
        checked={value.needs_approval}
        onChange={(v) => set("needs_approval", v)}
        label="Needs the client's approval"
        hint="For key steps: first draft, final revision, launch"
        disabled={value.visibility === "team"}
      />
      <FormField label="Description" htmlFor="dl-desc">
        <Textarea
          id="dl-desc"
          rows={4}
          value={value.description ?? ""}
          onChange={(e) => set("description", e.target.value)}
        />
      </FormField>
    </div>
  );
}

function QuickStatus({ d, busy, onSet }: { d: Deliverable; busy: boolean; onSet: (s: DeliverableStatus) => void }) {
  return (
    <FormField label="Status">
      <Segmented
        className="flex w-full"
        value={d.status}
        onChange={(s) => !busy && s !== d.status && onSet(s)}
        options={(Object.keys(DELIVERABLE_STATUS) as DeliverableStatus[]).map((s) => ({
          value: s,
          label: DELIVERABLE_STATUS[s].label,
        }))}
      />
    </FormField>
  );
}

function ApprovalBox({
  d,
  people,
  canEdit,
  busy,
  run,
}: {
  d: Deliverable;
  people: Person[];
  canEdit: boolean;
  busy: boolean;
  run: (work: () => Promise<void>, ok: string) => Promise<void>;
}) {
  const [note, setNote] = useState("");
  const by = d.approval_by ? personName(people, d.approval_by) || "The client" : "";
  return (
    <div className="space-y-2 rounded-lg border border-ink-200 p-3" data-testid="approval">
      <p className="flex items-center gap-1.5 text-sm font-medium text-ink-900">
        <CheckCircle2 className="size-4 text-ink-400" />
        Client approval
      </p>
      {d.approval === "none" && <p className="text-sm text-ink-500">Not requested yet.</p>}
      {d.approval === "requested" && <p className="text-sm text-ink-700">Waiting for the client.</p>}
      {(d.approval === "approved" || d.approval === "changes_requested") && (
        <p className="text-sm text-ink-700">
          {d.approval === "approved" ? "Approved" : "Changes requested"} by {by}
          {d.approval_at && ` on ${formatDate(d.approval_at.slice(0, 10))}`}.
          {d.approval_note && <span className="mt-1 block whitespace-pre-line text-ink-600">“{d.approval_note}”</span>}
        </p>
      )}
      {canEdit && d.approval !== "requested" && (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => run(() => api.requestApproval(d.id), "Approval requested.")}
        >
          <Send />
          {d.approval === "none" ? "Request approval" : "Request approval again"}
        </Button>
      )}
      {canEdit && d.approval === "requested" && (
        <div className="space-y-2">
          <p className="text-xs text-ink-500">Record the client's answer (if they replied by phone or email):</p>
          <Textarea
            rows={2}
            placeholder="What should change (needed for changes)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={busy}
              onClick={() => run(() => api.decide(d.id, "approved", note.trim() || null), "Marked as approved.")}
            >
              <CheckCircle2 />
              Approved
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !note.trim()}
              onClick={() => run(() => api.decide(d.id, "changes_requested", note.trim()), "Changes recorded.")}
            >
              <Undo2 />
              Changes requested
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function LinkedTasks({
  d,
  tasks,
  people,
  organizationId,
}: {
  d: Deliverable;
  tasks: LinkedTask[];
  people: Person[];
  organizationId: string | null;
}) {
  const params = new URLSearchParams({ deliverable: d.id, ...(organizationId ? { client: organizationId } : {}) });
  return (
    <div data-testid="deliverable-tasks">
      <div className="mb-1.5 flex items-center justify-between">
        <p className="text-xs font-medium text-ink-700">Tasks ({tasks.length})</p>
        <LinkButton size="sm" variant="ghost" to={`/admin/tasks/new?${params}`}>
          <Plus />
          New task
        </LinkButton>
      </div>
      {tasks.length === 0 ? (
        <p className="text-sm text-ink-500">No tasks yet. Work and time are logged on tasks.</p>
      ) : (
        <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
          {tasks.map((t) => (
            <li key={t.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <Link to={`/admin/tasks/${t.id}`} className="min-w-0 flex-1 truncate text-ink-900 hover:underline">
                <span className="text-ink-500">{t.code}</span> {t.name}
              </Link>
              <span className="text-xs text-ink-500">{personName(people, t.owner_id)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Comments({
  deliverableId,
  people,
  clientView,
}: {
  deliverableId: string;
  people: Person[];
  clientView: boolean;
}) {
  const { me } = useAuth();
  const toast = useToast();
  const q = useQuery(() => api.comments(deliverableId), [deliverableId]);
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("team");
  const [busy, setBusy] = useState(false);
  const rows = (q.data ?? []).filter((c) => !clientView || c.visibility === "client");

  async function add() {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.addComment(deliverableId, body, visibility);
      setBody("");
      await q.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="deliverable-comments">
      <p className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-ink-700">
        <MessageSquare className="size-3.5" />
        Comments ({rows.length})
      </p>
      <ul className="space-y-2">
        {rows.map((c) => (
          <li key={c.id} className="rounded-lg bg-ink-50 px-3 py-2">
            <p className="flex items-center gap-2 text-xs text-ink-500">
              <span className="font-medium text-ink-700">
                {(c.author_id && personName(people, c.author_id)) || c.legacy_author || "Client"}
              </span>
              {new Date(c.created_at).toLocaleString("en-US", {
                timeZone: me!.timezone,
                dateStyle: "medium",
                timeStyle: "short",
              })}
              {c.source === "email" && <Badge>By email</Badge>}
              {c.visibility === "team" && <Badge>Team only</Badge>}
            </p>
            <p className="mt-0.5 text-sm whitespace-pre-line text-ink-900">{c.body}</p>
          </li>
        ))}
      </ul>
      {!clientView && (
        <div className="mt-2 space-y-2">
          <Textarea
            aria-label="New comment"
            rows={2}
            value={body}
            placeholder="Write a comment"
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex items-center justify-between gap-2">
            <Segmented
              value={visibility}
              onChange={setVisibility}
              options={[
                { value: "team", label: "Team only" },
                { value: "client", label: "Client too" },
              ]}
            />
            <Button size="sm" onClick={add} disabled={busy || !body.trim()}>
              Comment
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
