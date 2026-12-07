import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { scopeOf } from "@/platform/permissions/can";
import { useQuery } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { resolveSetting } from "@/platform/settings/resolve";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { Input } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Sheet } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn, formatDate, formatShort } from "@/lib/utils";
import { api, RECENT_DAYS, type DayLog, type Task, type TimeSummary } from "../api";
import { addDays, dayLoad, suggestedPlan, todayIn, weekDays, weekStart, worksOn } from "../lib";
import { DurationInput } from "./duration-input";
import { loadLookups, nameMaps } from "./task-form";
import { Board, Draggable, DropColumn, LoadBar, MoveMenu, TaskCard } from "./board-kit";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const dayLabel = (d: string) => formatDate(d, { weekday: "short", month: "short", day: "numeric" });

/** Plan board: drag tasks onto the days of the week; each day shows planned hours against the working day. */
export default function PlanBoardPage() {
  const { me } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const today = todayIn(me!.timezone);
  const start = params.get("week") ?? weekStart(today);
  // An older week also needs the tasks completed back then (the lists keep only the last RECENT_DAYS days).
  const recentStart = addDays(today, -RECENT_DAYS);
  const person = params.get("person") ?? me!.id;
  const [weekend, setWeekend] = useState(false);
  const [search, setSearch] = useState("");
  const [sheet, setSheet] = useState<{ task: Task; date: string; minutes: number; existing?: DayLog } | null>(null);
  const days = weekDays(start, weekend);
  const end = addDays(start, 6);

  const q = useQuery(
    () =>
      Promise.all([
        api.tasksWithSummaries(start < recentStart ? start : undefined),
        loadLookups(),
        api.settings(),
        api.dayLogsRange([person], start, end),
      ]),
    [person, start],
    { key: `tasks:plan:${me!.id}:${person}:${start}` },
  );
  const [[tasks, summaries], lookups, settings, logs] = q.data ?? [
    [[] as Task[], [] as TimeSummary[]] as const,
    null,
    [],
    [] as DayLog[],
  ];
  const n = lookups ? nameMaps(lookups) : null;
  const capacity = resolveSetting<number>(settings, "tasks", "daily_capacity_minutes", { brand: "webstix" }, 480);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const sumById = new Map(summaries.map((s) => [s.task_id, s]));
  const editScope = scopeOf(me, "tasks.edit");
  const team = (lookups?.people ?? []).filter((p) => p.id === me!.id || editScope === "all" || p.in_my_team);
  const canPickPerson = editScope === "team" || editScope === "all";
  const personName = n?.person.get(person) ?? "";

  const setParam = (k: string, v: string | null) =>
    setParams(
      (p) => {
        if (v) p.set(k, v);
        else p.delete(k);
        return p;
      },
      { replace: true },
    );

  const linkName = (t: Task) =>
    t.kind === "client"
      ? (n?.org.get(t.organization_id ?? "") ?? "Client")
      : `Internal · ${n?.project.get(t.internal_project_id ?? "") ?? ""}`;
  const remaining = (t: Task) => Math.max(t.billable_minutes - (sumById.get(t.id)?.total_minutes ?? 0), 0);
  const plannedThisWeek = (taskId: string) =>
    logs.filter((l) => l.task_id === taskId).reduce((a, l) => a + l.planned_minutes, 0);
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const toPlan = tasks
    .filter((t) => t.status !== "completed" && worksOn(t, person))
    .filter((t) => {
      const text = `${t.code} ${t.name} ${linkName(t)}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .toSorted(
      (a, b) => Number(b.is_priority) - Number(a.is_priority) || (a.due_on ?? "9").localeCompare(b.due_on ?? "9"),
    );
  const dayLogs = (d: string) =>
    logs.filter((l) => l.work_date === d && (l.planned_minutes > 0 || l.actual_minutes > 0));

  async function run(p: Promise<unknown>, message: string) {
    try {
      await p;
      toast.success(message);
      await q.reload();
    } catch (e) {
      toast.error(errText(e));
    }
  }

  function openPlan(task: Task, date: string) {
    const existing = logs.find((l) => l.task_id === task.id && l.work_date === date);
    const free = dayLoad(dayLogs(date), capacity).free;
    const add = suggestedPlan(remaining(task), free);
    setSheet({ task, date, existing, minutes: (existing?.planned_minutes ?? 0) + add });
  }

  /** Drag ids: "task:<id>" from the list, "plan:<logId>" from a day. Targets: "day:<date>". */
  function drop(itemId: string, targetId: string) {
    const date = targetId.replace(/^day:/, "");
    if (itemId.startsWith("task:")) {
      const t = byId.get(itemId.slice(5));
      if (t) openPlan(t, date);
    } else if (itemId.startsWith("plan:")) {
      const log = logs.find((l) => l.id === itemId.slice(5));
      const t = log && byId.get(log.task_id);
      if (log && t)
        void run(api.movePlan(log.task_id, person, log.work_date, date), `"${t.name}" moved to ${dayLabel(date)}.`);
    }
  }

  async function removePlan(log: DayLog, t: Task) {
    const ok = await confirm({
      title: `Remove "${t.name}" from ${dayLabel(log.work_date)}?`,
      message:
        log.actual_minutes > 0
          ? "The plan is cleared; the time already logged stays."
          : "The plan for that day is removed.",
      confirmLabel: "Remove from day",
    });
    if (!ok) return;
    await run(
      log.actual_minutes > 0 || log.note
        ? api.updateDay(log.id, { planned_minutes: 0, actual_minutes: log.actual_minutes, note: log.note })
        : api.removeDay(log.id),
      `"${t.name}" removed from ${dayLabel(log.work_date)}.`,
    );
  }

  const dayTargets = days.map((d) => ({ id: `day:${d}`, label: `Plan on ${dayLabel(d)}` }));

  return (
    <div>
      <PageHeader
        title={person === me!.id ? "Plan my week" : `Plan · ${personName}`}
        description="Drag tasks onto a day. Each day shows the hours planned against the working day."
        actions={
          <LinkButton variant="outline" to="/admin/tasks/board">
            Work board
          </LinkButton>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous week"
          onClick={() => setParam("week", addDays(start, -7))}
        >
          <ChevronLeft />
        </Button>
        <Button variant="outline" onClick={() => setParam("week", null)} disabled={start === weekStart(today)}>
          This week
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Next week"
          onClick={() => setParam("week", addDays(start, 7))}
        >
          <ChevronRight />
        </Button>
        <span className="text-sm font-medium text-ink-800">
          {formatDate(start, { month: "short", day: "numeric" })} –{" "}
          {formatDate(addDays(start, weekend ? 6 : 4), { month: "short", day: "numeric", year: "numeric" })}
        </span>
        <span className="ml-auto flex items-center gap-3">
          {canPickPerson && (
            <Combobox
              className="w-56"
              aria-label="Person"
              clearable={false}
              options={team.map((p) => ({ value: p.id, label: p.id === me!.id ? `${p.name} (me)` : p.name }))}
              value={person}
              onChange={(v) => v && setParam("person", v === me!.id ? null : v)}
            />
          )}
          <Switch checked={weekend} onChange={setWeekend} label="Weekend" />
        </span>
      </div>

      <Board onDrop={drop}>
        <div className="flex items-start gap-4">
          <Card className="sticky top-4 w-64 shrink-0">
            <div className="border-b border-ink-100 p-3">
              <p className="mb-2 text-sm font-semibold text-ink-900">
                To plan <span className="font-normal text-ink-500">({toPlan.length})</span>
              </p>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-400" />
                <Input
                  className="h-8 pl-8 text-xs"
                  aria-label="Search tasks to plan"
                  placeholder="Search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="max-h-[calc(100vh-16rem)] space-y-2 overflow-y-auto p-3" data-column="to-plan">
              {toPlan.map((t) => {
                const rem = remaining(t);
                const wk = plannedThisWeek(t.id);
                return (
                  <Draggable key={t.id} id={`task:${t.id}`} from="list">
                    <TaskCard
                      id={t.id}
                      code={t.code}
                      name={t.name}
                      link={linkName(t)}
                      priority={t.is_priority}
                      dueOn={t.due_on}
                      today={today}
                      menu={
                        <MoveMenu
                          label={`Plan ${t.name}`}
                          targets={dayTargets}
                          onMove={(d) => openPlan(t, d.slice(4))}
                        />
                      }
                    />
                    <p className="mt-0.5 px-1 text-[11px] text-ink-400">
                      {t.billable_minutes > 0 ? `${formatShort(rem)} billable left` : "No billable set"}
                      {wk > 0 && ` · ${formatShort(wk)} planned this week`}
                    </p>
                  </Draggable>
                );
              })}
              {toPlan.length === 0 && !q.loading && (
                <p className="py-6 text-center text-xs text-ink-500">No open tasks.</p>
              )}
            </div>
          </Card>

          <div
            className="grid min-w-0 flex-1 gap-3 overflow-x-auto"
            style={{ gridTemplateColumns: `repeat(${days.length}, minmax(9.5rem, 1fr))` }}
          >
            {days.map((d) => {
              const items = dayLogs(d);
              const load = dayLoad(items, capacity);
              const isToday = d === today;
              return (
                <DropColumn key={d} id={`day:${d}`} testId={d} className="min-h-[60vh] rounded-xl bg-ink-50/70 p-2">
                  <div
                    className={cn("mb-2 rounded-lg bg-white p-2.5 ring-1 ring-ink-200", isToday && "ring-brand-300")}
                  >
                    <p className={cn("text-sm font-semibold", isToday ? "text-brand-700" : "text-ink-900")}>
                      {dayLabel(d)}
                      {isToday && <span className="ml-1.5 text-[11px] font-medium">Today</span>}
                    </p>
                    <div className="mt-1.5">
                      <LoadBar planned={load.planned} actual={load.actual} capacity={capacity} />
                    </div>
                    {load.over > 0 && (
                      <p className="mt-1 text-[11px] font-medium text-brand-700">
                        {formatShort(load.over)} over the day
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    {items.map((l) => {
                      const t = byId.get(l.task_id);
                      if (!t) return null;
                      return (
                        <Draggable key={l.id} id={`plan:${l.id}`} from={`day:${d}`} disabled={l.planned_minutes === 0}>
                          <TaskCard
                            id={t.id}
                            code={t.code}
                            name={t.name}
                            link={linkName(t)}
                            priority={t.is_priority}
                            planned={l.planned_minutes}
                            actual={l.actual_minutes}
                            onClick={() => setSheet({ task: t, date: d, existing: l, minutes: l.planned_minutes })}
                            menu={
                              <MoveMenu
                                label={`Move ${t.name}`}
                                targets={[
                                  ...dayTargets
                                    .filter((x) => x.id !== `day:${d}`)
                                    .map((x) => ({ ...x, label: x.label.replace("Plan on", "Move to") })),
                                  { id: "remove", label: "Remove from day" },
                                ]}
                                onMove={(target) =>
                                  target === "remove" ? void removePlan(l, t) : drop(`plan:${l.id}`, target)
                                }
                              />
                            }
                          />
                        </Draggable>
                      );
                    })}
                    {items.length === 0 && <p className="py-6 text-center text-[11px] text-ink-400">Drop tasks here</p>}
                  </div>
                </DropColumn>
              );
            })}
          </div>
        </div>
      </Board>

      {sheet && (
        <PlanSheet
          title={`${sheet.task.name} · ${dayLabel(sheet.date)}`}
          minutes={sheet.minutes}
          hasExisting={!!sheet.existing}
          onClose={() => setSheet(null)}
          onSave={async (minutes) => {
            await run(
              api.planDay(sheet.task.id, person, sheet.date, minutes),
              `Planned ${formatShort(minutes)} on ${dayLabel(sheet.date)}.`,
            );
            setSheet(null);
          }}
          onRemove={sheet.existing ? () => (setSheet(null), void removePlan(sheet.existing!, sheet.task)) : undefined}
        />
      )}
    </div>
  );
}

function PlanSheet({
  title,
  minutes,
  hasExisting,
  onClose,
  onSave,
  onRemove,
}: {
  title: string;
  minutes: number;
  hasExisting: boolean;
  onClose: () => void;
  onSave: (minutes: number) => Promise<void>;
  onRemove?: () => void;
}) {
  const [m, setM] = useState(minutes);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <div className="flex justify-between gap-2">
          {onRemove ? (
            <Button variant="outline" onClick={onRemove}>
              Remove from day
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={busy || m <= 0}
              onClick={async () => {
                setBusy(true);
                await onSave(m);
                setBusy(false);
              }}
            >
              Save plan
            </Button>
          </div>
        </div>
      }
    >
      <FormField
        label="Hours planned for this day"
        hint={hasExisting ? "Replaces what was planned for this day." : undefined}
      >
        <DurationInput label="Plan" value={m} onChange={setM} />
      </FormField>
    </Sheet>
  );
}
