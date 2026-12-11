import { PersonAvatar } from "@/platform/auth/avatars";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  Briefcase,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Pause,
  Play,
  RotateCcw,
  Square,
  Star,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader, useEditable, ViewFields } from "@/platform/layout/detail-page";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/field";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { daysUntil, formatDate, formatShort } from "@/lib/utils";
import { api, type Activity, type Comment, type Task, type TaskInput, type TaskStatus, type TimeEntry } from "../api";
import { elapsedMinutes, RECURRENCE, STATUS } from "../lib";
import { type Lookups, nameMaps, TaskDetailsFields, taskProblem, TaskTimeFields, TaskWorkFields } from "./task-form";
import { TimeLogCard } from "./time-log";
import { loadTaskPage, taskActivityKey, taskCommentsKey, taskPageKey } from "./task-page-data";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function TaskDetail() {
  const { id = "" } = useParams();
  const { me } = useAuth();
  const q = useQuery(() => loadTaskPage(id, me!.id), [id], { key: taskPageKey(me!.id, id) });
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  return <TaskRecord {...q.data} reload={q.reload} />;
}

function toInput(t: Task): TaskInput {
  return {
    name: t.name,
    description: t.description,
    type_id: t.type_id,
    category_id: t.category_id,
    kind: t.kind,
    organization_id: t.organization_id,
    domain_id: t.domain_id,
    client_service_id: t.client_service_id,
    internal_project_id: t.internal_project_id,
    project_id: t.project_id,
    deliverable_id: t.deliverable_id,
    owner_id: t.owner_id,
    status: t.status,
    is_priority: t.is_priority,
    scheduled_on: t.scheduled_on,
    due_on: t.due_on,
    recurrence: t.recurrence,
    recurrence_every: t.recurrence_every,
    recurrence_until: t.recurrence_until,
    // The primary person (owner) is always one of the assigned people.
    assignees: [...new Set([t.owner_id, ...t.task_assignees.map((a) => a.profile_id)])],
  };
}

function TaskRecord({
  task,
  logs,
  lookups,
  timer,
  reload,
}: {
  task: Task;
  logs: Awaited<ReturnType<typeof api.dayLogs>>;
  lookups: Lookups;
  timer: TimeEntry | null;
  reload: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const canEdit = usePermission("tasks.edit") && !task.deleted_at;
  const canDelete = usePermission("tasks.delete") && !task.deleted_at;
  const canBill = usePermission("tasks.set_billable") && !task.deleted_at;
  const edit = useEditable(toInput(task));
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useTabParam(["comments", "activity"] as const);
  const names = nameMaps(lookups);
  const people = new Map(lookups.people.map((p) => [p.id, p]));
  const assignees = [...new Set([task.owner_id, ...task.task_assignees.map((a) => a.profile_id)])];

  async function act(p: Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await p;
      toast.success(message);
      await reload();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    const v = { ...edit.draft!, name: edit.draft!.name.trim() };
    const problem = taskProblem(v);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      await api.update(task.id, v, assignees);
      toast.success("Task saved.");
      edit.done();
      await reload();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    const ok = await confirm({
      title: `Delete "${task.name}"?`,
      message: "It disappears from lists and day plans. Logged time stays in the audit log; it can be restored.",
      confirmLabel: "Delete task",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.remove(task.id);
      toast.success(`Task "${task.name}" deleted.`);
      navigate("/admin/tasks");
    } catch (e) {
      toast.error(errText(e));
      setBusy(false);
    }
  }
  const setStatus = (s: TaskStatus, message: string) => void act(api.setStatus(task.id, s), message);
  const running = timer?.task_id === task.id ? timer : null;

  const statusButtons = canEdit && (
    <>
      {task.status === "completed" ? (
        <Button variant="outline" disabled={busy} onClick={() => setStatus("in_progress", "Task reopened.")}>
          <RotateCcw /> Reopen
        </Button>
      ) : (
        <>
          {task.status === "on_hold" ? (
            <Button variant="outline" disabled={busy} onClick={() => setStatus("in_progress", "Task resumed.")}>
              <Play /> Resume
            </Button>
          ) : (
            <Button variant="outline" disabled={busy} onClick={() => setStatus("on_hold", "Task on hold.")}>
              <Pause /> Hold
            </Button>
          )}
          <Button variant="outline" disabled={busy} onClick={() => setStatus("completed", "Task completed.")}>
            <CheckCircle2 /> Complete
          </Button>
        </>
      )}
    </>
  );
  const timerButton = !task.deleted_at && task.status !== "completed" && (
    <TimerButton
      running={running}
      otherRunning={!!timer && !running}
      busy={busy}
      onStart={() =>
        void act(api.startTimer(task.id), timer && !running ? "Timer moved to this task." : "Timer started.")
      }
      onStop={() => void act(api.stopTimer(), "Timer stopped. Time added to today.")}
    />
  );

  const client = task.organization_id && names.org.get(task.organization_id);
  const link =
    task.kind === "client" ? (
      task.organization_id && (
        <Link to={`/admin/clients/${task.organization_id}`} className="hover:underline">
          {client ?? "Client"}
        </Link>
      )
    ) : (
      <span>Internal · {names.project.get(task.internal_project_id ?? "") ?? "Project"}</span>
    );

  return (
    <div className="space-y-6">
      <RecordHeader
        backTo="/admin/tasks"
        backLabel="Tasks"
        title={task.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs">{task.code}</span>
            {task.legacy_code && <span className="font-mono text-xs text-ink-400">({task.legacy_code})</span>}
            <span>·</span>
            {link}
          </span>
        }
        badges={
          <>
            <Badge tone={STATUS[task.status].tone}>{STATUS[task.status].label}</Badge>
            {task.is_priority && (
              <Badge tone="amber">
                <Star /> Priority
              </Badge>
            )}
            {task.deleted_at && <Badge tone="brand">Deleted</Badge>}
          </>
        }
        mode={edit.editing ? "edit" : "view"}
        busy={busy}
        canEdit={canEdit}
        canDelete={canDelete}
        onEdit={edit.start}
        onCancel={() => void edit.cancel()}
        onSave={() => void save()}
        onDelete={() => void remove()}
        extra={
          <>
            {timerButton}
            {statusButtons}
          </>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {/* Left: time (as in the approved prototype). Right: the task itself. */}
        <div className="space-y-6">
          <TimeLogCard
            task={task}
            logs={logs}
            people={people}
            canBill={canBill}
            canLog={!task.deleted_at}
            reload={reload}
          />
          <Card>
            <CardHeader title="Time & schedule" icon={<CalendarClock className="size-4" />} />
            <div className="p-5">
              {edit.editing ? (
                <TaskTimeFields value={edit.draft!} onChange={edit.setDraft} />
              ) : (
                <ViewFields
                  items={[
                    { label: "Scheduled on", value: task.scheduled_on && formatDate(task.scheduled_on) },
                    {
                      label: "Due date",
                      value: task.due_on && <DueText date={task.due_on} done={!!task.completed_at} />,
                    },
                    {
                      label: "Repeats",
                      wide: true,
                      value:
                        task.recurrence === "none"
                          ? "Does not repeat"
                          : `${RECURRENCE[task.recurrence]}${task.recurrence_every > 1 ? ` (every ${task.recurrence_every})` : ""}${
                              task.recurrence_until ? ` until ${formatDate(task.recurrence_until)}` : ""
                            }`,
                    },
                  ]}
                />
              )}
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Task details" icon={<ClipboardList className="size-4" />} />
            <div className="p-5">
              {edit.editing ? (
                <TaskDetailsFields value={edit.draft!} onChange={edit.setDraft} lookups={lookups} />
              ) : (
                <ViewFields
                  items={[
                    { label: "Task name", value: task.name, wide: true },
                    { label: "Task description", value: task.description, wide: true, hidden: !task.description },
                    {
                      label: "Assigned to",
                      wide: true,
                      value: (
                        <span className="flex flex-wrap gap-x-4 gap-y-1.5" data-testid="task-people">
                          {assignees.map((p) => (
                            <span key={p} className="inline-flex items-center gap-1.5">
                              <PersonChip id={p} name={names.person.get(p) ?? "Former staff"} />
                              {p === task.owner_id && assignees.length > 1 && <Badge tone="amber">Primary</Badge>}
                            </span>
                          ))}
                        </span>
                      ),
                    },
                    { label: "Status", value: STATUS[task.status].label },
                    { label: "Priority", value: task.is_priority ? "Priority task" : "Normal" },
                    { label: "Created by", value: names.person.get(task.created_by ?? "") },
                    {
                      label: "Completed",
                      value: task.completed_at && new Date(task.completed_at).toLocaleString(),
                      hidden: !task.completed_at,
                    },
                  ]}
                />
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Work for" icon={<Briefcase className="size-4" />} />
            <div className="p-5">
              {edit.editing ? (
                <TaskWorkFields value={edit.draft!} onChange={edit.setDraft} lookups={lookups} />
              ) : (
                <ViewFields
                  items={[
                    {
                      label: "Work for",
                      wide: true,
                      value:
                        task.kind === "client" ? (
                          client
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            {names.project.get(task.internal_project_id ?? "")}
                            <Badge>Internal</Badge>
                          </span>
                        ),
                    },
                    {
                      label: "Task type",
                      value: names.category.get(task.category_id ?? ""),
                      hidden: task.kind !== "client",
                    },
                    // The old activity list (General, Bug fix…): only on tasks that still have one.
                    { label: "Activity", value: names.type.get(task.type_id ?? ""), hidden: !task.type_id },
                    { label: "Domain", value: names.domain.get(task.domain_id ?? ""), hidden: !task.domain_id },
                    {
                      label: "Service",
                      value: names.service.get(task.client_service_id ?? ""),
                      hidden: !task.client_service_id,
                    },
                    {
                      label: "Project",
                      hidden: !task.project_id,
                      value: (
                        <Link to={`/admin/projects/${task.project_id}`} className="text-brand-700 hover:underline">
                          {names.clientProject.get(task.project_id ?? "") ?? "Open project"}
                        </Link>
                      ),
                    },
                    {
                      label: "Deliverable",
                      hidden: !task.deliverable_id,
                      value: names.deliverable.get(task.deliverable_id ?? "") ?? "—",
                    },
                  ]}
                />
              )}
            </div>
          </Card>
        </div>
      </div>

      <div>
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { value: "comments", label: "Comments" },
            { value: "activity", label: "Activity" },
          ]}
        />
        {tab === "comments" ? (
          <Comments taskId={task.id} names={names.person} />
        ) : (
          <ActivityList taskId={task.id} names={nameMaps(lookups)} />
        )}
      </div>
    </div>
  );
}

function PersonChip({ id, name }: { id?: string; name?: string }) {
  if (!name) return null;
  return (
    <span className="inline-flex items-center gap-2">
      <PersonAvatar id={id} name={name} size="sm" />
      {name}
    </span>
  );
}

function DueText({ date, done }: { date: string; done: boolean }) {
  const d = daysUntil(date);
  const when =
    d === 0 ? "Due today" : d > 0 ? `Due in ${d} day${d === 1 ? "" : "s"}` : `${-d} day${d === -1 ? "" : "s"} late`;
  return (
    <span>
      {formatDate(date)}
      {!done && <span className={d < 0 ? "ml-2 text-brand-700" : "ml-2 text-ink-500"}>{when}</span>}
    </span>
  );
}

function TimerButton({
  running,
  otherRunning,
  busy,
  onStart,
  onStop,
}: {
  running: TimeEntry | null;
  otherRunning: boolean;
  busy: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, [running]);
  if (running)
    return (
      <Button variant="dark" disabled={busy} onClick={onStop} data-testid="timer">
        <Square className="fill-current" /> Stop · {formatShort(elapsedMinutes(running.started_at, now))}
      </Button>
    );
  return (
    <Button
      variant="outline"
      disabled={busy}
      onClick={onStart}
      data-testid="timer"
      title={otherRunning ? "Stops the timer on your other task and starts it here." : undefined}
    >
      <Play /> Start timer
    </Button>
  );
}

function Comments({ taskId, names }: { taskId: string; names: Map<string, string> }) {
  const { me } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const q = useQuery(() => api.comments(taskId), [taskId], { key: taskCommentsKey(me!.id, taskId) });
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function post() {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.addComment(taskId, body);
      setBody("");
      toast.success("Comment added.");
      await q.reload();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove(c: Comment) {
    if (!(await confirm({ title: "Delete this comment?", confirmLabel: "Delete comment" }))) return;
    try {
      await api.removeComment(c.id);
      toast.success("Comment deleted.");
      await q.reload();
    } catch (e) {
      toast.error(errText(e));
    }
  }

  return (
    <Card>
      <ul className="divide-y divide-ink-100">
        {(q.data ?? []).map((c) => (
          <li key={c.id} className="flex gap-3 px-5 py-4">
            <PersonAvatar id={c.author_id} name={names.get(c.author_id) ?? "?"} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-ink-500">
                <span className="font-medium text-ink-800">{names.get(c.author_id) ?? "Former staff"}</span> ·{" "}
                {new Date(c.created_at).toLocaleString()}
              </p>
              <p className="mt-1 text-sm whitespace-pre-line text-ink-800">{c.body}</p>
            </div>
            {c.author_id === me!.id && (
              <Button size="icon" variant="ghost" aria-label="Delete comment" onClick={() => void remove(c)}>
                <Trash2 />
              </Button>
            )}
          </li>
        ))}
        {q.data?.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-500">No comments yet.</li>}
      </ul>
      <div className="flex flex-col gap-2 border-t border-ink-100 p-4">
        <Textarea
          aria-label="New comment"
          rows={2}
          placeholder="Write a comment…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="flex justify-end">
          <Button disabled={busy || !body.trim()} onClick={() => void post()}>
            Post comment
          </Button>
        </div>
      </div>
    </Card>
  );
}

const STATUS_LABEL = (v: unknown) => STATUS[v as TaskStatus]?.label ?? String(v);

function describe(a: Activity, n: ReturnType<typeof nameMaps>): string {
  const to = a.to_value as Record<string, unknown> | string | number | null;
  const obj = (to && typeof to === "object" ? to : {}) as Record<string, unknown>;
  const who = (id: unknown) => n.person.get(String(id)) ?? "someone";
  switch (a.event) {
    case "created":
      return "created the task";
    case "completed":
      return "completed the task";
    case "reopened":
      return "reopened the task";
    case "status_changed":
      return `changed status from ${STATUS_LABEL(a.from_value)} to ${STATUS_LABEL(to)}`;
    case "rescheduled":
      return `rescheduled to ${obj.scheduled_on ? formatDate(String(obj.scheduled_on)) : "no date"}${
        obj.due_on ? `, due ${formatDate(String(obj.due_on))}` : ""
      }`;
    case "billable_changed":
      return `set billable from ${formatShort(Number(a.from_value))} to ${formatShort(Number(to))}`;
    case "owner_changed":
      return `gave the task to ${who(to)}`;
    case "category_changed":
      return `changed task type to ${n.category.get(String(to)) ?? "none"}`;
    case "assignee_added":
      return `assigned ${who(to)}`;
    case "assignee_removed":
      return `removed ${who(to)}`;
    case "day_planned":
      return `planned ${formatShort(Number(obj.minutes))} for ${who(obj.profile_id)} on ${formatDate(String(obj.date))}`;
    case "time_logged": {
      const src = obj.source === "timer" ? " (timer)" : obj.source === "timer_auto" ? " (timer, auto-stopped)" : "";
      return `logged ${formatShort(Number(obj.minutes))} for ${who(obj.profile_id)} on ${formatDate(String(obj.date))}${src}`;
    }
    case "comment_added":
      return "added a comment";
    case "deleted":
      return "deleted the task";
    case "restored":
      return "restored the task";
    default:
      return a.event.replaceAll("_", " ");
  }
}

function ActivityList({ taskId, names }: { taskId: string; names: ReturnType<typeof nameMaps> }) {
  const { me } = useAuth();
  const q = useQuery(() => api.activity(taskId), [taskId], { key: taskActivityKey(me!.id, taskId) });
  return (
    <Card>
      <ul className="divide-y divide-ink-100">
        {(q.data ?? []).map((a) => {
          const actor = a.actor_id ? (names.person.get(a.actor_id) ?? "Former staff") : "System";
          return (
            <li key={a.id} className="flex items-center gap-3 px-5 py-3 text-sm">
              <PersonAvatar id={a.actor_id} name={actor} size="sm" />
              <span className="min-w-0 flex-1 text-ink-700">
                <span className="font-medium text-ink-900">{actor}</span> {describe(a, names)}
              </span>
              <span className="text-xs whitespace-nowrap text-ink-400">{new Date(a.created_at).toLocaleString()}</span>
            </li>
          );
        })}
        {q.data?.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-500">No activity yet.</li>}
      </ul>
    </Card>
  );
}
