import { PersonAvatar } from "@/platform/auth/avatars";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { scopeOf } from "@/platform/permissions/can";
import { useQuery } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { PageHeader } from "@/platform/layout/states";
import { resolveSetting } from "@/platform/settings/resolve";
import { LinkButton } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { cn, formatShort } from "@/lib/utils";
import { api, type DayLog, type Person, type Task, type TaskStatus, type TimeEntry } from "../api";
import { addDays, dayLoad, elapsedMinutes, isOnDay, STATUS, todayIn } from "../lib";
import { type Lookups, loadLookups, nameMaps } from "./task-form";
import { Board, Draggable, DropColumn, LoadBar, MoveMenu, TaskCard } from "./board-kit";

const COLUMNS: TaskStatus[] = ["not_started", "in_progress", "on_hold", "completed"];
const COLUMN_TOP: Record<TaskStatus, string> = {
  not_started: "border-t-ink-300",
  in_progress: "border-t-sky-500",
  on_hold: "border-t-amber-400",
  completed: "border-t-emerald-500",
};
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const VIEWS = ["mine", "team"] as const;

/** Work board: today's tasks by status. Moving a card to In progress starts my timer (status drives the timer). */
export default function WorkBoardPage() {
  const { me } = useAuth();
  const viewScope = scopeOf(me, "tasks.view");
  const canTeam = viewScope === "team" || viewScope === "all";
  const [view, setView] = useTabParam(VIEWS, "view");
  return (
    <div>
      <PageHeader
        title="Work board"
        description="Today's tasks by status. Drag a card to In progress to start working on it; your timer follows."
        actions={
          <LinkButton variant="outline" to="/admin/tasks/plan">
            Plan week
          </LinkButton>
        }
        primaryAction={
          <Can perm="tasks.create">
            <LinkButton to="/admin/tasks/new">
              <Plus />
              New task
            </LinkButton>
          </Can>
        }
      />
      {canTeam && (
        <Tabs
          items={[
            { value: "mine", label: "My board" },
            { value: "team", label: "Team" },
          ]}
          value={view}
          onChange={setView}
        />
      )}
      {view === "team" && canTeam ? <TeamBoard /> : <MyBoard />}
    </div>
  );
}

function linkOf(t: Task, n: ReturnType<typeof nameMaps> | null) {
  return t.kind === "client"
    ? (n?.org.get(t.organization_id ?? "") ?? "Client")
    : `Internal · ${n?.project.get(t.internal_project_id ?? "") ?? ""}`;
}

function MyBoard() {
  const { me } = useAuth();
  const toast = useToast();
  const today = todayIn(me!.timezone);
  const q = useQuery(
    () =>
      Promise.all([api.tasks(), loadLookups(), api.settings(), api.myDayLogs(me!.id, today), api.runningTimer(me!.id)]),
    [today],
    { key: `tasks:board:${me!.id}:${today}` },
  );
  const [tasks, lookups, settings, logs, timer] = q.data ?? [[], null, [], [] as DayLog[], null as TimeEntry | null];
  const [busy, setBusy] = useState(false);
  const n = lookups ? nameMaps(lookups) : null;
  const capacity = resolveSetting<number>(settings, "tasks", "daily_capacity_minutes", { brand: "webstix" }, 480);
  const logBy = new Map(logs.map((l) => [l.task_id, l]));
  const mine = tasks.filter((t) => isOnDay(t, me!.id, today, logBy.has(t.id)));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const load = dayLoad(logs, capacity);
  const running = timer && byId.get(timer.task_id);

  async function act(p: () => Promise<unknown>, message: string, undo?: () => Promise<unknown>) {
    setBusy(true);
    try {
      await p();
      toast.success(
        message,
        undo && {
          label: "Undo",
          run: () =>
            void undo()
              .then(() => q.reload())
              .catch((e) => toast.error(errText(e))),
        },
      );
      await q.reload();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  }

  function move(taskId: string, to: TaskStatus) {
    const t = byId.get(taskId);
    if (!t || busy || t.status === to) return;
    const from = t.status;
    const back = async () => {
      if (from !== "in_progress") return api.setStatus(t.id, from);
      if (to === "completed") await api.setStatus(t.id, "in_progress"); // reopen before the timer can start
      return api.startTimer(t.id);
    };
    if (to === "in_progress") {
      const other = timer && timer.task_id !== t.id ? byId.get(timer.task_id) : null;
      void act(
        async () => {
          if (from === "completed") await api.setStatus(t.id, "in_progress");
          await api.startTimer(t.id);
        },
        other ? `Working on "${t.name}". "${other.name}" is on hold.` : `Working on "${t.name}". Timer started.`,
      );
    } else if (to === "completed") {
      void act(() => api.setStatus(t.id, "completed"), `"${t.name}" completed.`, back);
    } else {
      const wasRunning = timer?.task_id === t.id;
      void act(
        () => api.setStatus(t.id, to),
        `"${t.name}" is ${STATUS[to].label.toLowerCase()}.${wasRunning ? " Timer stopped." : ""}`,
        back,
      );
    }
  }

  return (
    <>
      <Card className="mb-4 grid gap-4 p-4 sm:grid-cols-4">
        <Stat label="Planned today" value={formatShort(load.planned)} />
        <Stat label="Logged today" value={formatShort(load.actual)} />
        <div>
          <p className="mb-1 text-xs text-ink-500">My day</p>
          <LoadBar planned={load.planned} actual={load.actual} capacity={capacity} />
        </div>
        <Stat
          label="Working on"
          value={
            running ? (
              <Link to={`/admin/tasks/${running.id}`} className="hover:underline" data-testid="working-on">
                {running.name} · {formatShort(elapsedMinutes(timer!.started_at))}
              </Link>
            ) : (
              <span data-testid="working-on">Nothing running</span>
            )
          }
        />
      </Card>
      <Board onDrop={(item, target) => move(item.slice(5), target.slice(4) as TaskStatus)}>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((c) => {
            const cards = mine
              .filter((t) => t.status === c)
              .toSorted((a, b) => Number(b.is_priority) - Number(a.is_priority) || a.name.localeCompare(b.name));
            const planned = cards.reduce((a, t) => a + (logBy.get(t.id)?.planned_minutes ?? 0), 0);
            return (
              <DropColumn
                key={c}
                id={`col:${c}`}
                testId={c}
                className={cn("min-h-[55vh] rounded-xl border-t-4 bg-ink-50/70 p-2", COLUMN_TOP[c])}
              >
                <div className="mb-2 flex items-center justify-between px-1 pt-1">
                  <p className="text-sm font-semibold text-ink-900">
                    {STATUS[c].label} <span className="font-normal text-ink-500">({cards.length})</span>
                  </p>
                  {planned > 0 && (
                    <span className="text-xs text-ink-500 tabular-nums">{formatShort(planned)} plan</span>
                  )}
                </div>
                <div className="space-y-2">
                  {cards.map((t) => {
                    const l = logBy.get(t.id);
                    return (
                      <Draggable key={t.id} id={`task:${t.id}`} from={`col:${c}`} disabled={busy}>
                        <TaskCard
                          id={t.id}
                          code={t.code}
                          name={t.name}
                          link={linkOf(t, n)}
                          priority={t.is_priority}
                          dueOn={t.status === "completed" ? null : t.due_on}
                          today={today}
                          planned={l?.planned_minutes ?? 0}
                          actual={l?.actual_minutes ?? 0}
                          runningSince={timer?.task_id === t.id ? timer.started_at : null}
                          people={t.task_assignees.map((a) => n?.person.get(a.profile_id) ?? "?")}
                          menu={
                            <MoveMenu
                              label={`Move ${t.name}`}
                              targets={COLUMNS.filter((x) => x !== c).map((x) => ({
                                id: x,
                                label:
                                  x === "in_progress" ? "Start working (In progress)" : `Move to ${STATUS[x].label}`,
                              }))}
                              onMove={(x) => move(t.id, x as TaskStatus)}
                            />
                          }
                        />
                      </Draggable>
                    );
                  })}
                  {cards.length === 0 && <p className="py-8 text-center text-xs text-ink-400">Drop tasks here</p>}
                </div>
              </DropColumn>
            );
          })}
        </div>
      </Board>
      {mine.length === 0 && !q.loading && (
        <p className="mt-4 text-center text-sm text-ink-500">
          Nothing on today.{" "}
          <Link className="underline" to="/admin/tasks/plan">
            Plan your week
          </Link>{" "}
          or schedule a task for today.
        </p>
      )}
    </>
  );
}

function TeamBoard() {
  const { me } = useAuth();
  const all = scopeOf(me, "tasks.view") === "all";
  const [pick, setPick] = useState("");
  const [teamPick, setTeamPick] = useState("");
  const q = useQuery(
    async () => {
      const myToday = todayIn(me!.timezone);
      // The team's logs and timers start as soon as the people list is there (usually cached), not after the tasks.
      const lookupsP = loadLookups();
      const teamP = lookupsP.then(async (lookups) => {
        const team = lookups.people.filter((p) => p.id !== me!.id && (all || p.in_my_team));
        const ids = team.map((p) => p.id);
        const [logs, timers] = ids.length
          ? await Promise.all([
              api.dayLogsRange(ids, addDays(myToday, -1), addDays(myToday, 1)),
              api.runningTimers(ids),
            ])
          : [[], []];
        return { team, logs, timers };
      });
      const [tasks, lookups, settings, teams, { team, logs, timers }] = await Promise.all([
        api.tasks(),
        lookupsP,
        api.settings(),
        api.teams(),
        teamP,
      ]);
      return { tasks, lookups, settings, team, logs, timers, teams };
    },
    [],
    { key: `tasks:team:${me!.id}` },
  );
  // Live enough: refresh every minute.
  const { reload } = q;
  useEffect(() => {
    const t = window.setInterval(() => void reload(), 60_000);
    return () => window.clearInterval(t);
  }, [reload]);

  if (!q.data) return <p className="py-10 text-center text-sm text-ink-500">{q.error ?? "Loading team…"}</p>;
  const { tasks, lookups, settings, team, logs, timers, teams } = q.data;
  const capacity = resolveSetting<number>(settings, "tasks", "daily_capacity_minutes", { brand: "webstix" }, 480);
  const teamOptions = teams.filter((t) => t.members.some((m) => team.some((p) => p.id === m)));
  const inTeam = teams.find((t) => t.id === teamPick)?.members;
  const rows = team.filter((p) => (!pick || p.id === pick) && (!inTeam || inTeam.includes(p.id)));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-500">
          {team.length} {team.length === 1 ? "person" : "people"}
          {all ? "" : " in your team"} · read-only · refreshes every minute
        </p>
        <div className="flex flex-wrap gap-2">
          {teamOptions.length > 1 && (
            <Combobox
              className="w-56"
              aria-label="Team"
              placeholder="All teams"
              options={teamOptions.map((t) => ({ value: t.id, label: t.name }))}
              value={teamPick}
              onChange={setTeamPick}
            />
          )}
          <Combobox
            className="w-56"
            aria-label="Person"
            placeholder="Everyone"
            options={team.map((p) => ({ value: p.id, label: p.name }))}
            value={pick}
            onChange={setPick}
          />
        </div>
      </div>
      {team.length === 0 && (
        <Card className="p-8 text-center text-sm text-ink-500">
          No team yet. A Super Admin adds you as a team lead in Admin → Teams.
        </Card>
      )}
      <div className="space-y-3">
        {rows.map((p) => (
          <TeamRow
            key={p.id}
            person={p}
            tasks={tasks}
            lookups={lookups}
            logs={logs}
            timer={timers.find((t) => t.profile_id === p.id) ?? null}
            capacity={capacity}
          />
        ))}
      </div>
    </div>
  );
}

function TeamRow({
  person,
  tasks,
  lookups,
  logs,
  timer,
  capacity,
}: {
  person: Person;
  tasks: Task[];
  lookups: Lookups;
  logs: DayLog[];
  timer: TimeEntry | null;
  capacity: number;
}) {
  const n = nameMaps(lookups);
  const day = todayIn(person.timezone);
  const mine = logs.filter((l) => l.profile_id === person.id && l.work_date === day);
  const logBy = new Map(mine.map((l) => [l.task_id, l]));
  const cards = tasks.filter((t) => isOnDay(t, person.id, day, logBy.has(t.id)));
  const load = dayLoad(mine, capacity);
  const running = timer && tasks.find((t) => t.id === timer.task_id);
  return (
    <Card className="overflow-hidden" data-team-row={person.name}>
      <div className="grid gap-0 lg:grid-cols-[15rem_repeat(4,minmax(0,1fr))]">
        <div className="border-b border-ink-100 bg-ink-50/60 p-3 lg:border-r lg:border-b-0">
          <div className="flex items-center gap-2">
            <PersonAvatar id={person.id} name={person.name} size="sm" />
            <span className="truncate font-medium text-ink-900">{person.name}</span>
          </div>
          <p className="mt-2 text-xs text-ink-500">Working on</p>
          <p className={cn("truncate text-sm", running ? "font-medium text-emerald-700" : "text-ink-400")} data-now>
            {running ? (
              <Link to={`/admin/tasks/${running.id}`} className="hover:underline">
                {running.name} · {formatShort(elapsedMinutes(timer!.started_at))}
              </Link>
            ) : (
              "Nothing running"
            )}
          </p>
          <div className="mt-2">
            <LoadBar planned={load.planned} actual={load.actual} capacity={capacity} />
          </div>
        </div>
        {COLUMNS.map((c) => {
          const list = cards.filter((t) => t.status === c);
          return (
            <div key={c} className={cn("border-t-2 p-2 lg:border-t-0 lg:border-l lg:border-l-ink-100", COLUMN_TOP[c])}>
              <p className="mb-1.5 px-1 text-[11px] font-medium text-ink-500 uppercase">
                {STATUS[c].label} ({list.length})
              </p>
              <div className="space-y-1.5">
                {list.map((t) => (
                  <TaskCard
                    key={t.id}
                    compact
                    id={t.id}
                    code={t.code}
                    name={t.name}
                    priority={t.is_priority}
                    planned={logBy.get(t.id)?.planned_minutes || undefined}
                    actual={logBy.get(t.id)?.actual_minutes ?? 0}
                    runningSince={timer?.task_id === t.id ? timer.started_at : null}
                    link={linkOf(t, n)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-ink-500">{label}</p>
      <p className="mt-1 truncate text-base font-semibold text-ink-900">{value}</p>
    </div>
  );
}
