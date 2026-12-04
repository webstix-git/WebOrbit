import * as React from "react";
import {
  Briefcase,
  Building2,
  CalendarDays,
  CalendarPlus,
  ChevronRight,
  CircleCheck,
  Clock,
  FlaskConical,
  Info,
  Lock,
  Timer,
  TrendingDown,
  TrendingUp,
  UserRound,
} from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Input, Label, Segmented, Select, Textarea } from "@/components/ui/field";
import { TODAY, clients, internalProjects, members, sampleTask, type DayEntry, type ProjectType } from "@/data/mock";
import { cn, formatDate, formatLong, formatShort } from "@/lib/utils";

export default function TaskDetailsPage() {
  const [name, setName] = React.useState(sampleTask.name);
  const [description, setDescription] = React.useState(sampleTask.description);
  const [projectType, setProjectType] = React.useState<ProjectType>(sampleTask.projectType);
  const [clientId, setClientId] = React.useState(sampleTask.clientId);
  const [internalProjectId, setInternalProjectId] = React.useState(sampleTask.internalProjectId);
  const [assigneeId, setAssigneeId] = React.useState(sampleTask.assigneeId);
  const [dueDate, setDueDate] = React.useState(sampleTask.dueDate);
  const [needsTesting, setNeedsTesting] = React.useState<"yes" | "no">(sampleTask.needsTesting ? "yes" : "no");
  const [testingDate, setTestingDate] = React.useState(sampleTask.testingDate);
  const [days, setDays] = React.useState<DayEntry[]>(sampleTask.days);
  const [toast, setToast] = React.useState<string | null>(null);

  const estimate = sampleTask.approvedEstimateMinutes;
  const assignee = members.find((m) => m.id === assigneeId)!;
  const qa = members.find((m) => m.role.includes("QA"))!;

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
      {/* Page header */}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <nav className="mb-1.5 flex items-center gap-1 text-xs text-ink-500" aria-label="Breadcrumb">
            <span>Tasks</span>
            <ChevronRight className="h-3 w-3" />
            <span className="text-ink-800">WO-1042</span>
          </nav>
          <h1 className="text-2xl font-semibold tracking-tight text-ink-900">Task Details</h1>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost">Cancel</Button>
          <Button onClick={() => showToast("Task saved (demo only, not stored)")}>
            <CircleCheck />
            Save task
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* ---------------- Left: estimate summary + time log ---------------- */}
        <div className="space-y-5">
          <SummaryCard estimate={estimate} days={days} projectType={projectType} />
          <TimeLogCard days={days} setDays={setDays} assigneeId={assigneeId} onPlanned={(d) => showToast(`Day plan saved for ${d}`)} />
        </div>

        {/* ---------------- Right: task information ---------------- */}
        <div className="order-first space-y-5 lg:order-none">
          <Card>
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

          <Card>
            <div className="grid gap-5 p-5 sm:grid-cols-2">
              <div>
                <Label>Assigned to</Label>
                <div className="flex items-center gap-3 rounded-lg border border-ink-200 bg-ink-50/60 p-2.5">
                  <Avatar name={assignee.name} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-ink-900">{assignee.name}</div>
                    <div className="truncate text-xs text-ink-500">{assignee.role}</div>
                  </div>
                </div>
                <Select aria-label="Change assignee" className="mt-2 h-8 text-xs" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.role}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="due">Due date</Label>
                <DateInput id="due" value={dueDate} onChange={setDueDate} />
                <DueHint dueDate={dueDate} />
              </div>
            </div>
          </Card>

          <Card>
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-3">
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
              {needsTesting === "yes" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="testing-date">Testing on</Label>
                    <DateInput id="testing-date" value={testingDate} onChange={setTestingDate} />
                  </div>
                  <div>
                    <Label>Tested by</Label>
                    <div className="flex h-9 items-center gap-2 rounded-lg border border-ink-200 bg-ink-50/60 px-2.5 text-sm text-ink-800">
                      <Avatar name={qa.name} size="sm" className="h-6 w-6 text-[9px]" />
                      {qa.name}
                    </div>
                  </div>
                </div>
              )}
              <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <Info className="mt-px h-3.5 w-3.5 shrink-0" />
                Any testing time must be included in the approved estimate.
              </p>
            </div>
          </Card>
        </div>
      </div>

      {toast && (
        <div role="status" className="fixed right-6 bottom-6 z-50 flex items-center gap-2 rounded-lg bg-ink-900 px-4 py-3 text-sm text-white shadow-lg">
          <CircleCheck className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function DateInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <CalendarDays className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-400" />
      <Input id={id} type="date" className="pl-9" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function DueHint({ dueDate }: { dueDate: string }) {
  if (!dueDate) return null;
  const days = Math.round((new Date(dueDate + "T00:00:00").getTime() - new Date(TODAY + "T00:00:00").getTime()) / 86400000);
  const text = days < 0 ? `${-days} day${days === -1 ? "" : "s"} overdue` : days === 0 ? "Due today" : `Due in ${days} day${days === 1 ? "" : "s"}`;
  return <p className={cn("mt-1.5 text-xs", days < 0 ? "text-brand-600" : days <= 1 ? "text-amber-600" : "text-ink-500")}>{text}</p>;
}

/** Signed difference, e.g. "+10m", "−30m", "0m". */
function signed(min: number) {
  if (min === 0) return "0m";
  return (min > 0 ? "+" : "−") + formatShort(Math.abs(min));
}

/* ------------------------------------------------------------------ */

function SummaryCard({ estimate, days, projectType }: { estimate: number; days: DayEntry[]; projectType: ProjectType }) {
  const total = days.reduce((a, d) => a + (d.actualMinutes ?? 0), 0);
  const billable = Math.min(total, estimate);
  const overrun = Math.max(0, total - estimate);
  const isInternal = projectType === "internal";
  const scale = Math.max(total, estimate) || 1;

  return (
    <Card>
      <CardHeader
        title="Estimate summary"
        description="Logged time compared with the approved estimate"
        icon={<Timer className="h-3.5 w-3.5" />}
        action={
          overrun > 0 ? (
            <Badge tone="brand">
              <TrendingUp /> Overrun by {formatShort(overrun)}
            </Badge>
          ) : (
            <Badge tone="green">
              <TrendingDown /> {formatShort(estimate - total)} remaining
            </Badge>
          )
        }
      />
      <div className="p-5">
        {/* Approved estimate – read only, set by the manager */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ink-900 px-4 py-3 text-white">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-ink-300">
              <Lock className="h-3 w-3 text-ink-400" />
              Approved estimate
            </div>
            <div className="mt-0.5 text-xl font-semibold tracking-tight">{formatLong(estimate)}</div>
          </div>
          <div className="flex items-center gap-1 text-[11px] text-ink-400">
            <UserRound className="h-3 w-3" />
            Set by {sampleTask.estimateApprovedBy} (manager) · read only
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label="Total time logged" value={formatShort(total)} hint={`Across ${days.filter((d) => d.actualMinutes !== null).length} days`} />
          <Stat
            label={isInternal ? "Internal billable" : "Billable"}
            value={formatShort(billable)}
            hint="Up to the approved estimate"
            dot={isInternal ? "bg-violet-500" : "bg-emerald-500"}
          />
          <Stat label="Overrun" value={formatShort(overrun)} hint="Beyond the approved estimate" dot="bg-brand-600" emphasize={overrun > 0} />
        </div>

        <div className="relative mt-5 pt-5">
          <div className="absolute top-0 -translate-x-1/2 text-[10px] font-medium whitespace-nowrap text-ink-500" style={{ left: `${(estimate / scale) * 100}%` }}>
            Estimate {formatShort(estimate)}
          </div>
          <div className="flex h-3 overflow-hidden rounded-full bg-ink-100">
            <div className={cn("h-full transition-all", isInternal ? "bg-violet-500" : "bg-emerald-500")} style={{ width: `${(billable / scale) * 100}%` }} />
            <div
              className="h-full bg-brand-600 bg-[repeating-linear-gradient(135deg,transparent_0_4px,rgba(255,255,255,0.25)_4px_8px)] transition-all"
              style={{ width: `${(overrun / scale) * 100}%` }}
            />
          </div>
          <div className="absolute top-4 bottom-[-4px] w-px bg-ink-900" style={{ left: `${(estimate / scale) * 100}%` }} />
        </div>
      </div>
    </Card>
  );
}

function Stat({ label, value, hint, dot, emphasize }: { label: string; value: string; hint: string; dot?: string; emphasize?: boolean }) {
  return (
    <div className={cn("rounded-lg border p-3.5", emphasize ? "border-brand-200 bg-brand-50/50" : "border-ink-200 bg-white")}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-ink-600">
        {dot && <span className={cn("h-2 w-2 rounded-full", dot)} />}
        {label}
      </div>
      <div className={cn("mt-1.5 text-xl font-semibold tracking-tight tabular-nums", emphasize ? "text-brand-700" : "text-ink-900")}>{value}</div>
      <div className="mt-0.5 text-[11px] text-ink-500">{hint}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function TimeLogCard({
  days,
  setDays,
  assigneeId,
  onPlanned,
}: {
  days: DayEntry[];
  setDays: React.Dispatch<React.SetStateAction<DayEntry[]>>;
  assigneeId: string;
  onPlanned: (label: string) => void;
}) {
  const [date, setDate] = React.useState(TODAY);
  const existing = days.find((d) => d.date === date);
  const [h, setH] = React.useState("1");
  const [m, setM] = React.useState("0");

  // When the date changes, prefill with that day's existing plan.
  React.useEffect(() => {
    if (existing) {
      setH(String(Math.floor(existing.plannedMinutes / 60)));
      setM(String(existing.plannedMinutes % 60));
    }
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  const savePlan = (e: React.FormEvent) => {
    e.preventDefault();
    const plannedMinutes = (parseInt(h) || 0) * 60 + (parseInt(m) || 0);
    setDays((prev) => {
      const found = prev.find((d) => d.date === date);
      if (found) return prev.map((d) => (d.date === date ? { ...d, plannedMinutes } : d));
      return [...prev, { date, memberId: assigneeId, plannedMinutes, actualMinutes: null }];
    });
    onPlanned(formatDate(date, { weekday: "short", month: "short", day: "numeric" }));
  };

  const sorted = [...days].sort((a, b) => b.date.localeCompare(a.date));
  const totalPlan = days.reduce((a, d) => a + d.plannedMinutes, 0);
  const logged = days.filter((d) => d.actualMinutes !== null);
  const totalActual = logged.reduce((a, d) => a + (d.actualMinutes ?? 0), 0);
  const totalOverrun = logged.reduce((a, d) => a + ((d.actualMinutes ?? 0) - d.plannedMinutes), 0);

  return (
    <Card>
      <CardHeader title="Time log" description="One row per day: plan vs actual" icon={<Clock className="h-3.5 w-3.5" />} />

      {/* Day plan entry replaces "+ Log time" */}
      <form onSubmit={savePlan} className="border-b border-ink-100 bg-ink-50/60 px-5 py-4">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-ink-700">
          <CalendarPlus className="h-3.5 w-3.5 text-ink-500" />
          Plan a day
          {existing && <span className="font-normal text-ink-500">· updates the existing plan for this date</span>}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_76px_76px_auto] items-center gap-2">
          <DateInput id="plan-date" value={date} onChange={setDate} />
          <div className="relative">
            <Input type="number" min={0} max={12} value={h} onChange={(e) => setH(e.target.value)} className="pr-8" aria-label="Planned hours" />
            <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-ink-400">h</span>
          </div>
          <div className="relative">
            <Input type="number" min={0} max={59} step={5} value={m} onChange={(e) => setM(e.target.value)} className="pr-8" aria-label="Planned minutes" />
            <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-ink-400">m</span>
          </div>
          <Button type="submit" variant="dark">
            {existing ? "Update" : "Save plan"}
          </Button>
        </div>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead>
            <tr className="border-b border-ink-100 text-[11px] font-medium tracking-wide text-ink-500 uppercase">
              <th className="px-5 py-2.5 font-medium">Date</th>
              <th className="px-3 py-2.5 font-medium">Logged by</th>
              <th className="px-3 py-2.5 text-right font-medium">Day plan</th>
              <th className="px-3 py-2.5 text-right font-medium">Actual</th>
              <th className="px-5 py-2.5 text-right font-medium">Overrun</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {sorted.map((d) => {
              const who = members.find((mm) => mm.id === d.memberId);
              const diff = d.actualMinutes === null ? null : d.actualMinutes - d.plannedMinutes;
              return (
                <tr key={d.date} className={cn("hover:bg-ink-50/60", d.date === date && "bg-brand-50/40")}>
                  <td className="px-5 py-3 whitespace-nowrap text-ink-700">
                    {formatDate(d.date, { weekday: "short", month: "short", day: "2-digit" })}
                    {d.date === TODAY && <Badge tone="brand" className="ml-2">Today</Badge>}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      <Avatar name={who?.name ?? "?"} size="sm" />
                      <span className="text-ink-800">{who?.name.split(" ")[0]}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-ink-700">{formatShort(d.plannedMinutes)}</td>
                  <td className="px-3 py-3 text-right font-medium whitespace-nowrap tabular-nums text-ink-900">
                    {d.actualMinutes === null ? <span className="font-normal text-ink-400">Not logged</span> : formatShort(d.actualMinutes)}
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <OverrunCell diff={diff} />
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-ink-200 bg-ink-50/60 font-semibold">
              <td className="px-5 py-3 text-ink-900" colSpan={2}>
                Total
              </td>
              <td className="px-3 py-3 text-right tabular-nums text-ink-900">{formatShort(totalPlan)}</td>
              <td className="px-3 py-3 text-right tabular-nums text-ink-900">{formatShort(totalActual)}</td>
              <td className="px-5 py-3 text-right">
                <OverrunCell diff={totalOverrun} />
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="border-t border-ink-100 px-5 py-3 text-[11px] text-ink-500">
        Overrun here is actual vs that day's plan. <span className="text-brand-700">+</span> = took longer than planned,{" "}
        <span className="text-emerald-700">−</span> = finished under plan.
      </p>
    </Card>
  );
}

function OverrunCell({ diff }: { diff: number | null }) {
  if (diff === null) return <span className="text-ink-400">—</span>;
  return (
    <span
      className={cn(
        "inline-flex min-w-14 justify-center rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums",
        diff > 0 && "bg-brand-50 text-brand-700",
        diff < 0 && "bg-emerald-50 text-emerald-700",
        diff === 0 && "bg-ink-100 text-ink-600"
      )}
    >
      {signed(diff)}
    </span>
  );
}
