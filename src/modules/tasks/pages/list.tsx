import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Play, Plus, Square, Star } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { scopeOf } from "@/platform/permissions/can";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { resolveSetting } from "@/platform/settings/resolve";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DataTable, type Column, type FilterDef } from "@/components/ui/data-table";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { cn, formatDate, formatShort } from "@/lib/utils";
import { api, RECENT_DAYS, type DayLog, type Task, type TimeEntry, type TimeSummary } from "../api";
import { addDays, elapsedMinutes, searchTerm, STATUS, todayIn, weekStart } from "../lib";
import { loadLookups, nameMaps } from "./task-form";
import { LateWork } from "./late-work";
import { prefetchTask } from "./task-page-data";

const name = (m: Map<string, string> | undefined, id: string | null) => (id && m?.get(id)) || "";

type Row = Task & { sum?: TimeSummary; today?: DayLog };
const TABS = ["today", "mine", "team", "all", "late"] as const;
type Tab = (typeof TABS)[number];

const WHEN = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "overdue", label: "Overdue" },
  { value: "unscheduled", label: "Not scheduled" },
];

export default function TasksPage() {
  const { me } = useAuth();
  const toast = useToast();
  const today = todayIn(me!.timezone);
  const viewScope = scopeOf(me, "tasks.view");
  const [tab, setTab] = useTabParam(TABS);
  const q = useQuery(
    () =>
      Promise.all([
        api.tasksWithSummaries(),
        loadLookups(),
        api.myDayLogs(me!.id, today),
        api.runningTimer(me!.id),
        api.settings(),
      ]),
    [today],
    { key: `tasks:list:${me!.id}:${today}` },
  );
  const [[recent, recentSums], lookups, myLogs, timer, settings] = q.data ?? [
    [[] as Task[], [] as TimeSummary[]] as const,
    null,
    [] as DayLog[],
    null as TimeEntry | null,
    [],
  ];
  const [busy, setBusy] = useState(false);
  const n = lookups ? nameMaps(lookups) : null;
  // Older tasks are not loaded up front: the search box finds them on the server (name or code).
  const [params] = useSearchParams();
  const term = useDebounced(searchTerm(params.get("q") ?? ""), 400);
  const older = useQuery(async () => {
    const found = await api.searchTasks(term);
    const have = new Set(recent.map((t) => t.id));
    const extra = found.filter((t) => !have.has(t.id));
    return [extra, await api.summaries(extra.map((t) => t.id))] as const;
  }, [term, q.data]);
  const [olderTasks, olderSums] = older.data ?? [[] as Task[], [] as TimeSummary[]];
  const tasks = olderTasks.length ? [...recent, ...olderTasks] : recent;
  const sumById = new Map([...recentSums, ...olderSums].map((s) => [s.task_id, s]));
  const logById = new Map(myLogs.map((l) => [l.task_id, l]));
  const team = new Set((lookups?.people ?? []).filter((p) => p.in_my_team).map((p) => p.id));
  const capacity = resolveSetting<number>(settings, "tasks", "daily_capacity_minutes", { brand: "webstix" }, 480);

  const involved = (t: Task) =>
    t.owner_id === me!.id || t.created_by === me!.id || t.task_assignees.some((a) => a.profile_id === me!.id);
  const mineToWork = (t: Task) => t.owner_id === me!.id || t.task_assignees.some((a) => a.profile_id === me!.id);
  const onTeam = (t: Task) => team.has(t.owner_id) || t.task_assignees.some((a) => team.has(a.profile_id));
  const rows: Row[] = tasks.map((t) => ({ ...t, sum: sumById.get(t.id), today: logById.get(t.id) }));
  const byTab: Record<Exclude<Tab, "late">, Row[]> = {
    today: rows.filter(
      (t) =>
        logById.has(t.id) ||
        (mineToWork(t) &&
          ((t.status !== "completed" && !!t.scheduled_on && t.scheduled_on <= today) ||
            (t.status === "completed" && t.completed_at?.slice(0, 10) === today))),
    ),
    mine: rows.filter(involved),
    team: rows.filter(onTeam),
    all: rows,
  };
  const showTeam = viewScope === "team" || viewScope === "all";
  const showAll = viewScope === "all";
  const tabs = [
    { value: "today" as const, label: "Today", count: byTab.today.length },
    { value: "mine" as const, label: "My tasks", count: byTab.mine.length },
    ...(showTeam ? [{ value: "team" as const, label: "Team", count: byTab.team.length }] : []),
    ...(showAll ? [{ value: "all" as const, label: "All", count: byTab.all.length }] : []),
    { value: "late" as const, label: "Late work" },
  ];

  async function timerAction(p: Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await p;
      toast.success(message);
      await q.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const linkName = (t: Task) =>
    t.kind === "client" ? name(n?.org, t.organization_id) : `Internal · ${name(n?.project, t.internal_project_id)}`;
  const isToday = tab === "today";

  const columns: Column<Row>[] = [
    {
      key: "code",
      header: "Code",
      sortValue: (t) => t.code,
      className: "whitespace-nowrap font-mono text-xs",
      render: (t) => t.code,
    },
    {
      key: "name",
      header: "Task",
      sortValue: (t) => t.name,
      render: (t) => (
        <span className="flex items-center gap-1.5">
          {t.is_priority && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-500" aria-label="Priority" />}
          <Link to={t.id} className="font-medium text-ink-900 hover:underline">
            {t.name}
          </Link>
        </span>
      ),
    },
    { key: "link", header: "Client / project", sortValue: linkName, render: linkName },
    {
      key: "type",
      header: "Activity (old)",
      hidden: true,
      sortValue: (t) => name(n?.type, t.type_id),
      render: (t) => name(n?.type, t.type_id) || "—",
    },
    {
      key: "category",
      header: "Task type",
      hidden: isToday,
      sortValue: (t) => name(n?.category, t.category_id),
      render: (t) => name(n?.category, t.category_id) || "—",
    },
    {
      key: "owner",
      header: "Owner",
      sortValue: (t) => name(n?.person, t.owner_id),
      render: (t) => name(n?.person, t.owner_id) || "—",
    },
    {
      key: "scheduled",
      header: "Scheduled",
      hidden: isToday,
      sortValue: (t) => t.scheduled_on,
      className: "whitespace-nowrap",
      render: (t) => (t.scheduled_on ? formatDate(t.scheduled_on, { month: "short", day: "2-digit" }) : "—"),
    },
    {
      key: "due",
      header: "Due",
      sortValue: (t) => t.due_on,
      className: "whitespace-nowrap",
      render: (t) =>
        t.due_on ? (
          <span className={cn(t.status !== "completed" && t.due_on < today && "font-medium text-brand-700")}>
            {formatDate(t.due_on, { month: "short", day: "2-digit" })}
          </span>
        ) : (
          "—"
        ),
    },
    {
      key: "plan",
      className: "whitespace-nowrap",
      header: "Plan today",
      hidden: !isToday,
      align: "right",
      sortValue: (t) => t.today?.planned_minutes ?? 0,
      render: (t) => formatShort(t.today?.planned_minutes ?? 0),
    },
    {
      key: "actual",
      className: "whitespace-nowrap",
      header: "Actual today",
      hidden: !isToday,
      align: "right",
      sortValue: (t) => t.today?.actual_minutes ?? 0,
      render: (t) => formatShort(t.today?.actual_minutes ?? 0),
    },
    {
      key: "billable",
      className: "whitespace-nowrap",
      header: "Billable",
      align: "right",
      sortValue: (t) => t.billable_minutes,
      render: (t) => (t.billable_minutes ? formatShort(t.billable_minutes) : "—"),
    },
    {
      key: "logged",
      className: "whitespace-nowrap",
      header: "Logged",
      align: "right",
      sortValue: (t) => t.sum?.total_minutes ?? 0,
      render: (t) => formatShort(t.sum?.total_minutes ?? 0),
    },
    {
      key: "overrun",
      className: "whitespace-nowrap",
      header: "Overrun",
      align: "right",
      sortValue: (t) => t.sum?.overrun_minutes ?? 0,
      render: (t) =>
        t.sum?.overrun_minutes ? (
          <span className="font-medium text-brand-700">{formatShort(t.sum.overrun_minutes)}</span>
        ) : (
          "—"
        ),
    },
    {
      key: "status",
      header: "Status",
      className: "whitespace-nowrap",
      sortValue: (t) => STATUS[t.status].label,
      render: (t) => <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>,
    },
    {
      key: "timer",
      header: "",
      hidden: !isToday,
      align: "right",
      render: (t) => {
        if (t.status === "completed") return null;
        const running = timer?.task_id === t.id;
        return running ? (
          <Button
            size="sm"
            variant="dark"
            disabled={busy}
            onClick={() => void timerAction(api.stopTimer(), "Timer stopped. Time added to today.")}
          >
            <Square className="fill-current" /> {formatShort(elapsedMinutes(timer.started_at))}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            aria-label={`Start timer on ${t.name}`}
            onClick={() => void timerAction(api.startTimer(t.id), "Timer started.")}
          >
            <Play /> Start
          </Button>
        );
      },
    },
  ];

  const people = lookups?.people ?? [];
  const filters: FilterDef<Row>[] = [
    {
      key: "status",
      label: "Status",
      options: [
        { value: "open", label: "Open (not completed)" },
        ...Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label })),
      ],
      match: (t, v) => (v === "open" ? t.status !== "completed" : t.status === v),
    },
    {
      key: "when",
      label: "When",
      hidden: isToday,
      options: WHEN,
      match: (t, v) => {
        if (v === "unscheduled") return !t.scheduled_on;
        if (v === "overdue") return t.status !== "completed" && !!t.due_on && t.due_on < today;
        if (!t.scheduled_on) return false;
        if (v === "today") return t.scheduled_on === today;
        const start = weekStart(today);
        return t.scheduled_on >= start && t.scheduled_on <= addDays(start, 6);
      },
    },
    {
      key: "client",
      label: "Client",
      options: (lookups?.organizations ?? []).map((o) => ({ value: o.id, label: o.name })),
      match: (t, v) => t.organization_id === v,
    },
    {
      key: "owner",
      label: "Person",
      hidden: tab === "mine" || isToday,
      options: people.map((p) => ({ value: p.id, label: p.name })),
      match: (t, v) => t.owner_id === v || t.task_assignees.some((a) => a.profile_id === v),
    },
    {
      key: "type",
      label: "Activity (old)",
      hidden: isToday,
      options: (lookups?.types ?? []).map((o) => ({ value: o.id, label: o.name })),
      match: (t, v) => t.type_id === v,
    },
    {
      key: "category",
      label: "Task type",
      hidden: isToday,
      options: (lookups?.categories ?? []).map((o) => ({ value: o.id, label: o.name })),
      match: (t, v) => t.category_id === v,
    },
    { key: "priority", label: "Priority", match: (t) => t.is_priority },
  ];

  const plannedToday = myLogs.reduce((a, l) => a + l.planned_minutes, 0);
  const actualToday = myLogs.reduce((a, l) => a + l.actual_minutes, 0);
  const runningTask = timer && tasks.find((t) => t.id === timer.task_id);

  return (
    <div>
      <PageHeader
        title="Tasks"
        description="Plan the day, log time with the timer, and keep billable work on budget."
        actions={
          <>
            <LinkButton variant="outline" to="plan">
              Plan week
            </LinkButton>
            <LinkButton variant="outline" to="board">
              Board
            </LinkButton>
          </>
        }
        primaryAction={
          <Can perm="tasks.create">
            <LinkButton to="new">
              <Plus />
              New task
            </LinkButton>
          </Can>
        }
      />
      <Tabs items={tabs} value={tab} onChange={setTab} />
      {tab === "late" ? (
        <LateWork tasks={tasks} people={lookups?.people ?? []} />
      ) : (
        <>
          {isToday && (
            <Card className="mb-4 grid gap-4 p-4 sm:grid-cols-4">
              <Stat label="Planned today" value={formatShort(plannedToday)} />
              <Stat label="Logged today" value={formatShort(actualToday)} />
              <Stat
                label="Capacity"
                value={`${formatShort(capacity)} · ${Math.round((Math.max(plannedToday, actualToday) / Math.max(capacity, 1)) * 100)}%`}
                warn={Math.max(plannedToday, actualToday) > capacity}
              />
              <Stat
                label="Timer"
                value={
                  runningTask ? (
                    <Link to={runningTask.id} className="hover:underline">
                      {runningTask.name} · {formatShort(elapsedMinutes(timer!.started_at))}
                    </Link>
                  ) : (
                    "Not running"
                  )
                }
              />
            </Card>
          )}
          <DataTable
            key={tab}
            rows={byTab[tab]}
            columns={columns}
            filters={filters}
            rowKey={(t) => t.id}
            rowHref={(t) => t.id}
            onRowHover={(t) => prefetchTask(me!.id, t.id)}
            searchText={(t) =>
              `${t.code} ${t.legacy_code ?? ""} ${t.name} ${linkName(t)} ${name(n?.person, t.owner_id)} ${(t.tags ?? []).join(" ")}`
            }
            searchPlaceholder="Search code, task, client or person"
            defaultSort={isToday ? { key: "name", dir: "asc" } : { key: "scheduled", dir: "desc" }}
            loading={q.loading}
            error={q.error}
            emptyText={
              isToday
                ? "Nothing planned for today. Plan a day on a task, or schedule one for today."
                : "No tasks here yet."
            }
          />
          {!isToday && (
            <p className="mt-2 text-xs text-ink-500">
              Shows open tasks and tasks completed in the last {RECENT_DAYS} days. To find an older task, search for its
              name or code{older.loading && term.length >= 3 ? " (searching…)" : ""}.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: React.ReactNode; warn?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-ink-500">{label}</p>
      <p className={cn("mt-1 truncate text-base font-semibold text-ink-900", warn && "text-brand-700")}>{value}</p>
    </div>
  );
}

/** The value, once it has stopped changing for `ms`. */
function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
