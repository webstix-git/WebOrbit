import * as React from "react";
import {
  Briefcase,
  Building2,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  Clock,
  FlaskConical,
  History,
  Lock,
  Plus,
  Timer,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserRound,
} from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Input, Label, Segmented, Select, Textarea } from "@/components/ui/field";
import {
  TODAY,
  clients,
  internalProjects,
  members,
  sampleTask,
  type DayPlan,
  type ProjectType,
  type TimeLog,
} from "@/data/mock";
import { cn, formatDate, formatLong, formatShort } from "@/lib/utils";

export default function TaskCreatePage() {
  const [name, setName] = React.useState(sampleTask.name);
  const [description, setDescription] = React.useState(sampleTask.description);
  const [projectType, setProjectType] = React.useState<ProjectType>(sampleTask.projectType);
  const [clientId, setClientId] = React.useState(sampleTask.clientId);
  const [internalProjectId, setInternalProjectId] = React.useState(sampleTask.internalProjectId);
  const [assigneeId, setAssigneeId] = React.useState(sampleTask.assigneeId);
  const [dueDate, setDueDate] = React.useState(sampleTask.dueDate);
  const [needsTesting, setNeedsTesting] = React.useState<"yes" | "no">(sampleTask.needsTesting ? "yes" : "no");
  const [logs, setLogs] = React.useState<TimeLog[]>(sampleTask.timeLogs);
  const [plans, setPlans] = React.useState<DayPlan[]>(sampleTask.dayPlans);
  const [toast, setToast] = React.useState<string | null>(null);

  const estimate = sampleTask.approvedEstimateMinutes;
  const assignee = members.find((m) => m.id === assigneeId)!;
  const qa = members.find((m) => m.role.includes("QA"))!;

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Page header */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav className="mb-1.5 flex items-center gap-1 text-xs text-ink-500" aria-label="Breadcrumb">
            <span>Tasks</span>
            <ChevronRight className="h-3 w-3" />
            <span className="text-ink-800">New task</span>
          </nav>
          <h1 className="text-2xl font-semibold tracking-tight text-ink-900">Create Task</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost">Cancel</Button>
          <Button variant="outline" onClick={() => showToast("Draft saved (demo only)")}>
            Save draft
          </Button>
          <Button onClick={() => showToast("Task created (demo only, not saved)")}>
            <CircleCheck />
            Create task
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* ---------------- Left column ---------------- */}
        <div className="space-y-5">
          <Card>
            <CardHeader title="Task details" description="What needs to be done and for whom." icon={<Briefcase className="h-3.5 w-3.5" />} />
            <div className="space-y-5 p-5">
              <div>
                <Label htmlFor="task-name">Task name</Label>
                <Input id="task-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Build contact form" />
              </div>
              <div>
                <Label htmlFor="task-desc">Task description</Label>
                <Textarea
                  id="task-desc"
                  rows={5}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Add context, acceptance criteria, links…"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end">
                <div>
                  <Label>Project type</Label>
                  <Segmented
                    value={projectType}
                    onChange={setProjectType}
                    className="w-full sm:w-56"
                    options={[
                      { value: "client", label: <><Building2 /> Client</> },
                      { value: "internal", label: <><Briefcase /> Internal</> },
                    ]}
                  />
                </div>
                {projectType === "client" ? (
                  <div>
                    <Label htmlFor="client">Which client?</Label>
                    <Select id="client" value={clientId} onChange={(e) => setClientId(e.target.value)}>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : (
                  <div>
                    <Label htmlFor="internal">Internal project</Label>
                    <Select id="internal" value={internalProjectId} onChange={(e) => setInternalProjectId(e.target.value)}>
                      {internalProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
              </div>
            </div>
          </Card>

          <TimeLogCard
            logs={logs}
            setLogs={setLogs}
            estimate={estimate}
            projectType={projectType}
            assigneeId={assigneeId}
          />
        </div>

        {/* ---------------- Right sidebar ---------------- */}
        <aside className="space-y-5">
          <Card>
            <div className="space-y-4 p-5">
              <div>
                <Label>Assigned to</Label>
                <div className="flex items-center gap-3 rounded-lg border border-ink-200 bg-ink-50/60 p-3">
                  <Avatar name={assignee.name} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-ink-900">{assignee.name}</div>
                    <div className="truncate text-xs text-ink-500">{assignee.role}</div>
                  </div>
                </div>
                <Select
                  aria-label="Change assignee"
                  className="mt-2 h-8 text-xs"
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.role}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="due">Due date</Label>
                <div className="relative">
                  <CalendarDays className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-400" />
                  <Input id="due" type="date" className="pl-9" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </div>
                <DueHint dueDate={dueDate} />
              </div>
            </div>
          </Card>

          <PlanningCard estimate={estimate} plans={plans} setPlans={setPlans} onSaved={() => showToast("Today's plan updated")} />

          <Card>
            <div className="p-5">
              <div className="mb-2 flex items-center justify-between">
                <Label className="mb-0 flex items-center gap-1.5">
                  <FlaskConical className="h-3.5 w-3.5 text-ink-500" />
                  Needs testing
                </Label>
                <Segmented
                  value={needsTesting}
                  onChange={setNeedsTesting}
                  className="w-32"
                  options={[
                    { value: "yes", label: "Yes" },
                    { value: "no", label: "No" },
                  ]}
                />
              </div>
              <p className="text-xs text-ink-500">
                {needsTesting === "yes" ? (
                  <>
                    Will move to <span className="font-medium text-ink-800">QA ({qa.name})</span> once marked complete.
                  </>
                ) : (
                  "Task will close directly when marked complete."
                )}
              </p>
            </div>
          </Card>
        </aside>
      </div>

      {toast && (
        <div
          role="status"
          className="fixed right-6 bottom-6 z-50 flex items-center gap-2 rounded-lg bg-ink-900 px-4 py-3 text-sm text-white shadow-lg"
        >
          <CircleCheck className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function DueHint({ dueDate }: { dueDate: string }) {
  if (!dueDate) return null;
  const days = Math.round((new Date(dueDate + "T00:00:00").getTime() - new Date(TODAY + "T00:00:00").getTime()) / 86400000);
  const text = days < 0 ? `${-days} day${days === -1 ? "" : "s"} overdue` : days === 0 ? "Due today" : `Due in ${days} day${days === 1 ? "" : "s"}`;
  return <p className={cn("mt-1.5 text-xs", days < 0 ? "text-brand-600" : days <= 1 ? "text-amber-600" : "text-ink-500")}>{text}</p>;
}

/* ------------------------------------------------------------------ */

function TimeLogCard({
  logs,
  setLogs,
  estimate,
  projectType,
  assigneeId,
}: {
  logs: TimeLog[];
  setLogs: React.Dispatch<React.SetStateAction<TimeLog[]>>;
  estimate: number;
  projectType: ProjectType;
  assigneeId: string;
}) {
  const [adding, setAdding] = React.useState(false);
  const [date, setDate] = React.useState(TODAY);
  const [h, setH] = React.useState("0");
  const [m, setM] = React.useState("30");
  const [note, setNote] = React.useState("");

  const total = logs.reduce((a, l) => a + l.minutes, 0);
  const withinEstimate = Math.min(total, estimate);
  const extra = Math.max(0, total - estimate);
  const diff = total - estimate;
  const isInternal = projectType === "internal";

  const addLog = (e: React.FormEvent) => {
    e.preventDefault();
    const minutes = (parseInt(h) || 0) * 60 + (parseInt(m) || 0);
    if (minutes <= 0) return;
    setLogs((prev) => [...prev, { id: crypto.randomUUID(), date, memberId: assigneeId, note: note || "Work logged", minutes }]);
    setNote("");
    setAdding(false);
  };

  const scale = Math.max(total, estimate) || 1;
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <Card>
      <CardHeader
        title="Time log"
        description={`${logs.length} entries · compared against the approved estimate`}
        icon={<Clock className="h-3.5 w-3.5" />}
        action={
          <Button size="sm" variant={adding ? "ghost" : "outline"} onClick={() => setAdding((v) => !v)}>
            {adding ? "Close" : (<><Plus /> Log time</>)}
          </Button>
        }
      />

      {adding && (
        <form onSubmit={addLog} className="grid gap-3 border-b border-ink-100 bg-ink-50/60 px-5 py-4 sm:grid-cols-[140px_70px_70px_minmax(0,1fr)_auto] sm:items-end">
          <div>
            <Label htmlFor="log-date">Date</Label>
            <Input id="log-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="log-h">Hours</Label>
            <Input id="log-h" type="number" min={0} max={12} value={h} onChange={(e) => setH(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="log-m">Mins</Label>
            <Input id="log-m" type="number" min={0} max={59} step={5} value={m} onChange={(e) => setM(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="log-note">Work done</Label>
            <Input id="log-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you work on?" />
          </div>
          <Button type="submit" variant="dark">Add</Button>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-ink-100 text-[11px] font-medium tracking-wide text-ink-500 uppercase">
              <th className="px-5 py-2.5 font-medium">Date</th>
              <th className="px-3 py-2.5 font-medium">Logged by</th>
              <th className="px-3 py-2.5 font-medium">Work done</th>
              <th className="px-3 py-2.5 text-right font-medium">Duration</th>
              <th className="w-10 px-3 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {sorted.map((log) => {
              const who = members.find((mm) => mm.id === log.memberId);
              return (
                <tr key={log.id} className="group hover:bg-ink-50/60">
                  <td className="px-5 py-3 whitespace-nowrap text-ink-700">{formatDate(log.date, { weekday: "short", month: "short", day: "2-digit" })}</td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      <Avatar name={who?.name ?? "?"} size="sm" />
                      <span className="text-ink-800">{who?.name.split(" ")[0]}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-ink-600">{log.note}</td>
                  <td className="px-3 py-3 text-right font-medium whitespace-nowrap tabular-nums text-ink-900">{formatShort(log.minutes)}</td>
                  <td className="px-3 py-3">
                    <button
                      onClick={() => setLogs((p) => p.filter((x) => x.id !== log.id))}
                      className="rounded p-1 text-ink-300 opacity-0 transition group-hover:opacity-100 hover:bg-brand-50 hover:text-brand-600"
                      title="Remove entry"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {logs.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-sm text-ink-500">
                  No time logged yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Estimate vs actual */}
      <div className="border-t border-ink-100 px-5 py-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-medium text-ink-700">Logged vs approved estimate</div>
          {diff > 0 ? (
            <Badge tone="brand">
              <TrendingUp /> Overrun by {formatShort(diff)}
            </Badge>
          ) : diff < 0 ? (
            <Badge tone="green">
              <TrendingDown /> Under run · {formatShort(-diff)} remaining
            </Badge>
          ) : (
            <Badge tone="neutral">On estimate</Badge>
          )}
        </div>

        <div className="relative pt-5">
          <div
            className="absolute top-0 -translate-x-1/2 text-[10px] font-medium whitespace-nowrap text-ink-500"
            style={{ left: `${(estimate / scale) * 100}%` }}
          >
            Estimate {formatShort(estimate)}
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-ink-100">
            <div
              className={cn("h-full transition-all", isInternal ? "bg-violet-500" : "bg-emerald-500")}
              style={{ width: `${(withinEstimate / scale) * 100}%` }}
            />
            <div
              className="h-full bg-brand-600 bg-[repeating-linear-gradient(135deg,transparent_0_4px,rgba(255,255,255,0.25)_4px_8px)] transition-all"
              style={{ width: `${(extra / scale) * 100}%` }}
            />
          </div>
          <div
            className="absolute top-4 bottom-[-4px] w-px bg-ink-900"
            style={{ left: `${(estimate / scale) * 100}%` }}
          />
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label="Total time logged" value={formatShort(total)} hint={`${logs.length} entries`} />
          <Stat
            label={isInternal ? "Internal billable" : "Billable"}
            value={formatShort(withinEstimate)}
            hint={isInternal ? "Internal project, within estimate" : "Up to the approved estimate"}
            dot={isInternal ? "bg-violet-500" : "bg-emerald-500"}
            tag={isInternal ? <Badge tone="violet">Internal</Badge> : undefined}
          />
          <Stat
            label="Non-billable"
            value={formatShort(extra)}
            hint="Time beyond the approved estimate"
            dot="bg-brand-600"
            emphasize={extra > 0}
          />
        </div>
      </div>
    </Card>
  );
}

function Stat({
  label,
  value,
  hint,
  dot,
  tag,
  emphasize,
}: {
  label: string;
  value: string;
  hint: string;
  dot?: string;
  tag?: React.ReactNode;
  emphasize?: boolean;
}) {
  return (
    <div className={cn("rounded-lg border p-3.5", emphasize ? "border-brand-200 bg-brand-50/50" : "border-ink-200 bg-white")}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-ink-600">
          {dot && <span className={cn("h-2 w-2 rounded-full", dot)} />}
          {label}
        </div>
        {tag}
      </div>
      <div className={cn("mt-1.5 text-2xl font-semibold tracking-tight tabular-nums", emphasize ? "text-brand-700" : "text-ink-900")}>{value}</div>
      <div className="mt-0.5 text-[11px] text-ink-500">{hint}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function PlanningCard({
  estimate,
  plans,
  setPlans,
  onSaved,
}: {
  estimate: number;
  plans: DayPlan[];
  setPlans: React.Dispatch<React.SetStateAction<DayPlan[]>>;
  onSaved: () => void;
}) {
  const todays = plans.find((p) => p.date === TODAY);
  const [h, setH] = React.useState(String(Math.floor((todays?.minutes ?? 0) / 60)));
  const [m, setM] = React.useState(String((todays?.minutes ?? 0) % 60));

  const save = () => {
    const minutes = (parseInt(h) || 0) * 60 + (parseInt(m) || 0);
    setPlans((prev) => [{ date: TODAY, minutes }, ...prev.filter((p) => p.date !== TODAY)]);
    onSaved();
  };

  const sorted = [...plans].sort((a, b) => b.date.localeCompare(a.date));
  const totalPlanned = plans.reduce((a, p) => a + p.minutes, 0);

  return (
    <Card>
      <div className="space-y-5 p-5">
        {/* Approved estimate – read only */}
        <div>
          <Label className="flex items-center gap-1.5">
            <Timer className="h-3.5 w-3.5 text-ink-500" />
            Approved estimate
          </Label>
          <div className="flex items-center justify-between rounded-lg bg-ink-900 px-4 py-3 text-white">
            <span className="text-lg font-semibold tracking-tight">{formatLong(estimate)}</span>
            <Lock className="h-4 w-4 text-ink-400" />
          </div>
          <p className="mt-1.5 flex items-center gap-1 text-[11px] text-ink-500">
            <UserRound className="h-3 w-3" />
            Set by {sampleTask.estimateApprovedBy} (manager) · read only
          </p>
        </div>

        {/* Planned today */}
        <div className="border-t border-ink-100 pt-5">
          <Label>Planned time today</Label>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Input type="number" min={0} max={12} value={h} onChange={(e) => setH(e.target.value)} className="pr-12" aria-label="Planned hours" />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink-400">hrs</span>
            </div>
            <div className="relative flex-1">
              <Input type="number" min={0} max={59} step={5} value={m} onChange={(e) => setM(e.target.value)} className="pr-12" aria-label="Planned minutes" />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-ink-400">min</span>
            </div>
            <Button size="sm" variant="dark" className="h-9" onClick={save}>
              Save
            </Button>
          </div>
        </div>

        {/* History */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-medium text-ink-700">
              <History className="h-3.5 w-3.5 text-ink-500" />
              History of day plan
            </span>
            <span className="text-[11px] text-ink-500">{formatShort(totalPlanned)} total</span>
          </div>
          <ul className="divide-y divide-ink-100 rounded-lg border border-ink-200">
            {sorted.map((p) => (
              <li key={p.date} className="flex items-center justify-between px-3 py-2 text-xs">
                <span className="flex items-center gap-2 text-ink-700">
                  {formatDate(p.date, { weekday: "short", month: "short", day: "2-digit" })}
                  {p.date === TODAY && <Badge tone="brand">Today</Badge>}
                </span>
                <span className="font-medium tabular-nums text-ink-900">{formatShort(p.minutes)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}
