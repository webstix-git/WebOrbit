import { PersonAvatar } from "@/platform/auth/avatars";
import { useState } from "react";
import { CalendarDays, Clock, Lock, Pencil, TrendingUp, User } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { scopeOf } from "@/platform/permissions/can";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Sheet } from "@/components/ui/sheet";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn, formatDate, formatLong, formatShort } from "@/lib/utils";
import { api, type DayLog, type Person, type Task } from "../api";
import { dayVariance, signed, timeTotals, todayIn } from "../lib";
import { DurationInput } from "./duration-input";

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Left half of the Task Details design: billable, logged, overrun, plan a day, one row per day. */
export function TimeLogCard({
  task,
  logs,
  people,
  canBill,
  canLog,
  reload,
}: {
  task: Task;
  logs: DayLog[];
  people: Map<string, Person>;
  canBill: boolean;
  canLog: boolean;
  reload: () => Promise<void>;
}) {
  const { me } = useAuth();
  const toast = useToast();
  const today = todayIn(me!.timezone);
  const t = timeTotals(task.billable_minutes, logs);
  const billLabel = task.kind === "client" ? "Billable" : "Internal billable";
  const [plan, setPlan] = useState({ date: today, minutes: 60 });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<DayLog | null>(null);
  const editScope = scopeOf(me, "tasks.edit");
  const canFix = (l: DayLog) =>
    canLog &&
    (l.profile_id === me!.id ||
      editScope === "all" ||
      (editScope === "team" && !!people.get(l.profile_id)?.in_my_team));
  const rows = logs.toSorted(
    (a, b) => b.work_date.localeCompare(a.work_date) || a.profile_id.localeCompare(b.profile_id),
  );

  async function savePlan() {
    if (!plan.date) return toast.error("Choose a date.");
    setBusy(true);
    try {
      await api.planDay(task.id, me!.id, plan.date, plan.minutes);
      toast.success(`Planned ${formatShort(plan.minutes)} on ${formatDate(plan.date)}.`);
      await reload();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 border-b border-ink-100 px-5 py-4">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <Clock className="size-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-ink-900">Time log</h2>
            <p className="mt-0.5 text-xs text-ink-500">Logged time against billable hours, one row per day</p>
          </div>
        </div>
        {t.overrun > 0 && (
          <Badge tone="brand">
            <TrendingUp /> Overrun by {formatShort(t.overrun)}
          </Badge>
        )}
      </div>

      <div className="grid gap-3 px-5 pt-5 sm:grid-cols-3">
        <BillableTile task={task} label={billLabel} people={people} canBill={canBill} reload={reload} />
        <div className="rounded-xl border border-ink-200 p-4">
          <p className="text-xs text-ink-500">Total time logged</p>
          <p className="mt-2 text-xl font-semibold text-ink-900" data-testid="total-logged">
            {formatShort(t.logged)}
          </p>
          <p className="mt-1 text-xs text-ink-500">
            Across {t.days} day{t.days === 1 ? "" : "s"}
          </p>
        </div>
        <div
          className={cn("rounded-xl border p-4", t.overrun > 0 ? "border-brand-200 bg-brand-50/50" : "border-ink-200")}
        >
          <p className="flex items-center gap-1.5 text-xs text-ink-500">
            <span className={cn("size-2 rounded-full", t.overrun > 0 ? "bg-brand-600" : "bg-ink-300")} /> Overrun
          </p>
          <p
            className={cn("mt-2 text-xl font-semibold", t.overrun > 0 ? "text-brand-700" : "text-ink-900")}
            data-testid="overrun"
          >
            {formatShort(t.overrun)}
          </p>
          <p className="mt-1 text-xs text-ink-500">
            {task.billable_minutes > 0 ? "Beyond the billable hours" : "Counts once billable is set"}
          </p>
        </div>
      </div>

      <div className="px-5 pt-4 pb-5">
        <div className="relative h-5">
          {t.markPct !== null && (
            <span
              className="absolute -top-0.5 -translate-x-1/2 text-[11px] whitespace-nowrap text-ink-500"
              style={{ left: `${Math.min(Math.max(t.markPct, 8), 92)}%` }}
            >
              {billLabel} {formatShort(task.billable_minutes)}
            </span>
          )}
        </div>
        <div className="relative flex h-2.5 overflow-hidden rounded-full bg-ink-100">
          <div className="bg-emerald-500" style={{ width: `${t.withinPct}%` }} />
          <div
            className="bg-brand-600"
            style={{
              width: `${t.overrunPct}%`,
              backgroundImage: "repeating-linear-gradient(135deg, rgba(255,255,255,.35) 0 4px, transparent 4px 8px)",
            }}
          />
          {t.markPct !== null && (
            <span className="absolute inset-y-0 w-0.5 bg-ink-900" style={{ left: `${t.markPct}%` }} />
          )}
        </div>
      </div>

      {canLog && (
        <div className="border-t border-ink-100 bg-ink-50/60 px-5 py-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs text-ink-600">
            <CalendarDays className="size-3.5" />
            <span className="font-medium text-ink-800">Plan a day</span>
            <span className="text-ink-500">· updates the existing plan for this date</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <Input
              type="date"
              aria-label="Plan date"
              className="w-44 flex-1"
              value={plan.date}
              onChange={(e) => setPlan({ ...plan, date: e.target.value })}
            />
            <DurationInput label="Plan" value={plan.minutes} onChange={(m) => setPlan({ ...plan, minutes: m })} />
            <Button variant="dark" disabled={busy} onClick={() => void savePlan()}>
              Update
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-[11px] tracking-wide text-ink-500 uppercase">
            <tr className="border-y border-ink-100">
              <th className="px-5 py-2.5 font-medium">Date</th>
              <th className="px-3 py-2.5 font-medium">Logged by</th>
              <th className="px-3 py-2.5 text-right font-medium">Day plan</th>
              <th className="px-3 py-2.5 text-right font-medium">Actual</th>
              <th className="px-5 py-2.5 text-right font-medium">Overrun</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ink-100">
            {rows.map((l) => {
              const who = people.get(l.profile_id)?.name ?? "Former staff";
              const fix = canFix(l);
              return (
                <tr
                  key={l.id}
                  className={cn(l.work_date === today && "bg-brand-50/40", fix && "cursor-pointer hover:bg-ink-50")}
                  onClick={fix ? () => setEditing(l) : undefined}
                  title={fix ? "Correct this day" : undefined}
                >
                  <td className="px-5 py-3 whitespace-nowrap text-ink-800">
                    {formatDate(l.work_date, { weekday: "short", month: "short", day: "2-digit" })}
                    {l.work_date === today && (
                      <Badge tone="brand" className="ml-2">
                        Today
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <span className="inline-flex items-center gap-2">
                      <PersonAvatar id={l.profile_id} name={who} size="sm" />
                      {who.split(" ")[0]}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-right text-ink-600 tabular-nums">{formatShort(l.planned_minutes)}</td>
                  <td className="px-3 py-3 text-right font-medium text-ink-900 tabular-nums">
                    {formatShort(l.actual_minutes)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    <VarianceChip minutes={dayVariance(l)} />
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-5 py-8 text-center text-ink-500">
                  No time planned or logged yet.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr className="border-t-2 border-ink-200 bg-ink-50/60 font-semibold text-ink-900">
                <td className="px-5 py-3" colSpan={2}>
                  Total
                </td>
                <td className="px-3 py-3 text-right tabular-nums">{formatShort(t.planned)}</td>
                <td className="px-3 py-3 text-right tabular-nums">{formatShort(t.logged)}</td>
                <td className="px-5 py-3 text-right">
                  <VarianceChip minutes={t.logged - t.planned} />
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="border-t border-ink-100 px-5 py-3 text-xs text-ink-500">
        Overrun here is actual vs that day&apos;s plan. + = took longer than planned, − = finished under plan.
        {canLog && " Click a day to correct it."}
      </p>
      {editing && (
        <DaySheet
          log={editing}
          who={people.get(editing.profile_id)?.name ?? "Former staff"}
          onClose={() => setEditing(null)}
          reload={reload}
        />
      )}
    </Card>
  );
}

function VarianceChip({ minutes }: { minutes: number }) {
  return (
    <span
      className={cn(
        "inline-block min-w-14 rounded-md px-2 py-0.5 text-center text-xs font-semibold tabular-nums",
        minutes > 0 && "bg-brand-50 text-brand-700",
        minutes < 0 && "bg-emerald-50 text-emerald-700",
        minutes === 0 && "bg-ink-100 text-ink-600",
      )}
    >
      {signed(minutes, formatShort)}
    </span>
  );
}

function BillableTile({
  task,
  label,
  people,
  canBill,
  reload,
}: {
  task: Task;
  label: string;
  people: Map<string, Person>;
  canBill: boolean;
  reload: () => Promise<void>;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [draft, setDraft] = useState<number | null>(null);
  const setBy = task.billable_set_by ? people.get(task.billable_set_by)?.name : null;

  async function save() {
    if (draft === null || draft === task.billable_minutes) return setDraft(null);
    const ok = await confirm({
      title: `Set ${label.toLowerCase()} to ${formatShort(draft)}?`,
      message: `It was ${formatShort(task.billable_minutes)}. Overrun is worked out from this.`,
      confirmLabel: "Set billable",
      tone: "default",
    });
    if (!ok) return;
    try {
      await api.setBillable(task.id, draft);
      toast.success(`${label} set to ${formatShort(draft)}.`);
      setDraft(null);
      await reload();
    } catch (e) {
      toast.error(errText(e));
    }
  }

  return (
    <div className="rounded-xl bg-ink-900 p-4 text-white" data-testid="billable-tile">
      <p className="flex items-center justify-between text-xs text-ink-300">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-emerald-400" /> {label}
        </span>
        {canBill && draft === null ? (
          <button
            type="button"
            aria-label={`Edit ${label.toLowerCase()}`}
            className="rounded p-0.5 text-ink-300 hover:bg-white/10 hover:text-white"
            onClick={() => setDraft(task.billable_minutes)}
          >
            <Pencil className="size-3.5" />
          </button>
        ) : (
          !canBill && <Lock className="size-3.5" aria-label="Only managers change this" />
        )}
      </p>
      {draft === null ? (
        <>
          <p className="mt-2 text-xl font-semibold">{formatLong(task.billable_minutes)}</p>
          <p className="mt-1 flex items-center gap-1 text-xs text-ink-300">
            <User className="size-3" />
            {setBy ? `Set by ${setBy}` : task.billable_minutes > 0 ? "Set in the old planner" : "Not set yet"}
          </p>
        </>
      ) : (
        <div className="mt-2 space-y-2 text-ink-900">
          <DurationInput label="Billable" value={draft} onChange={setDraft} className="[&>div]:w-auto [&>div]:flex-1" />
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void save()}>
              Save
            </Button>
            <Button size="sm" variant="ghost" className="text-ink-200" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Correct one day (side panel: a child item, UI standard 4). */
function DaySheet({
  log,
  who,
  onClose,
  reload,
}: {
  log: DayLog;
  who: string;
  onClose: () => void;
  reload: () => Promise<void>;
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [v, setV] = useState({ planned: log.planned_minutes, actual: log.actual_minutes, note: log.note ?? "" });
  const [busy, setBusy] = useState(false);
  const day = formatDate(log.work_date, { weekday: "short", month: "short", day: "2-digit" });

  async function run(p: Promise<void>, message: string) {
    setBusy(true);
    try {
      await p;
      toast.success(message);
      onClose();
      await reload();
    } catch (e) {
      toast.error(errText(e));
      setBusy(false);
    }
  }
  async function remove() {
    const ok = await confirm({
      title: `Delete ${who}'s row for ${day}?`,
      message: "The plan and the logged time for that day are removed from this task.",
      confirmLabel: "Delete day",
    });
    if (ok) await run(api.removeDay(log.id), `Day ${day} removed.`);
  }

  return (
    <Sheet
      title={`${who} · ${day}`}
      onClose={onClose}
      footer={
        <div className="flex justify-between gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void remove()}>
            Delete day
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                void run(
                  api.updateDay(log.id, {
                    planned_minutes: v.planned,
                    actual_minutes: v.actual,
                    note: v.note.trim() || null,
                  }),
                  `Day ${day} saved.`,
                )
              }
            >
              Save day
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <FormField label="Day plan">
          <DurationInput label="Day plan" value={v.planned} onChange={(planned) => setV({ ...v, planned })} />
        </FormField>
        <FormField label="Actual" hint="The timer adds to this; correct it here if the timer was off.">
          <DurationInput label="Actual" value={v.actual} onChange={(actual) => setV({ ...v, actual })} />
        </FormField>
        <FormField label="Note" htmlFor="day-note">
          <Textarea id="day-note" rows={3} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
        </FormField>
      </div>
    </Sheet>
  );
}
