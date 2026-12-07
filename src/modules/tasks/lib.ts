import type { BadgeTone } from "@/components/ui/badge";
import type { DayLog, Recurrence, TaskStatus } from "./api";

export const STATUS: Record<TaskStatus, { label: string; tone: BadgeTone }> = {
  not_started: { label: "Not started", tone: "neutral" },
  in_progress: { label: "In progress", tone: "blue" },
  on_hold: { label: "On hold", tone: "amber" },
  completed: { label: "Completed", tone: "green" },
};
export const RECURRENCE: Record<Recurrence, string> = {
  none: "Does not repeat",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

/** Today's date ("YYYY-MM-DD") in an IANA timezone. */
export function todayIn(timezone: string, now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** "YYYY-MM-DD" plus n days. */
export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Monday of the week containing iso. */
export function weekStart(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(iso, -((dow + 6) % 7));
}

/** The time-log tiles (billing-terms.md): logged inside billable, overrun beyond it. No billable set = no overrun. */
export function timeTotals(billable: number, logs: readonly Pick<DayLog, "planned_minutes" | "actual_minutes">[]) {
  const planned = logs.reduce((a, l) => a + l.planned_minutes, 0);
  const logged = logs.reduce((a, l) => a + l.actual_minutes, 0);
  const within = billable > 0 ? Math.min(logged, billable) : logged;
  const overrun = billable > 0 ? Math.max(logged - billable, 0) : 0;
  // Progress bar: the billable mark sits at billable / max(billable, logged).
  const scale = Math.max(billable, logged, 1);
  return {
    planned,
    logged,
    within,
    overrun,
    days: new Set(logs.filter((l) => l.actual_minutes > 0).map((l) => (l as DayLog).work_date)).size,
    withinPct: (within / scale) * 100,
    overrunPct: (overrun / scale) * 100,
    markPct: billable > 0 ? (billable / scale) * 100 : null,
  };
}

/** A day row's variance: actual vs that day's plan (+ took longer, − finished under). */
export function dayVariance(l: Pick<DayLog, "planned_minutes" | "actual_minutes">): number {
  return l.actual_minutes - l.planned_minutes;
}

/** "+10m", "−30m", "0m". */
export function signed(minutes: number, fmt: (m: number) => string): string {
  if (minutes === 0) return "0m";
  return `${minutes > 0 ? "+" : "−"}${fmt(Math.abs(minutes))}`;
}

/** "2h 30m" / "2.5" / "150" / "2:30" -> minutes; null when unreadable. */
export function parseDuration(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return 0;
  const hm = /^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m)?$/.exec(s);
  if (hm && (hm[1] || hm[2])) return Math.round(Number(hm[1] ?? 0) * 60 + Number(hm[2] ?? 0));
  const colon = /^(\d+):([0-5]\d)$/.exec(s);
  if (colon) return Number(colon[1]) * 60 + Number(colon[2]);
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 60);
  return null;
}

/** Elapsed minutes of a running timer. */
export function elapsedMinutes(startedAt: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 60_000));
}

/** Owner or assignee: the person works on this task. */
export function worksOn(t: { owner_id: string; task_assignees: { profile_id: string }[] }, personId: string): boolean {
  return t.owner_id === personId || t.task_assignees.some((a) => a.profile_id === personId);
}

/**
 * The tasks on a person's day (Today tab, Work board): anything they have a day log for, plus their tasks
 * scheduled up to that day and still open, plus their tasks completed that day.
 */
export function isOnDay(
  t: {
    status: TaskStatus;
    scheduled_on: string | null;
    completed_at: string | null;
    owner_id: string;
    task_assignees: { profile_id: string }[];
  },
  personId: string,
  day: string,
  hasLog: boolean,
): boolean {
  if (hasLog) return true;
  if (!worksOn(t, personId)) return false;
  if (t.status === "completed") return t.completed_at?.slice(0, 10) === day;
  return !!t.scheduled_on && t.scheduled_on <= day;
}

/** The days of a week starting on Monday `start` (5 or 7). */
export function weekDays(start: string, weekend: boolean): string[] {
  return Array.from({ length: weekend ? 7 : 5 }, (_, i) => addDays(start, i));
}

/** A day's load against capacity. */
export function dayLoad(logs: readonly Pick<DayLog, "planned_minutes" | "actual_minutes">[], capacity: number) {
  const planned = logs.reduce((a, l) => a + l.planned_minutes, 0);
  const actual = logs.reduce((a, l) => a + l.actual_minutes, 0);
  return {
    planned,
    actual,
    free: Math.max(capacity - planned, 0),
    over: Math.max(planned - capacity, 0),
    pct: capacity > 0 ? Math.min((planned / capacity) * 100, 100) : 0,
  };
}

/**
 * Hours suggested when a task is dropped on a day: what is left of its billable time (else 1h),
 * no more than the day's free time (unless the day is full), rounded up to 15 minutes, at least 15.
 */
export function suggestedPlan(remainingBillable: number, free: number): number {
  const want = remainingBillable > 0 ? remainingBillable : 60;
  const m = free > 0 ? Math.min(want, free) : want;
  return Math.max(15, Math.ceil(m / 15) * 15);
}

/**
 * Assigned people and the primary one (stored as owner_id). The primary stays when still picked;
 * otherwise the first person picked becomes primary ("" when nobody is picked).
 */
export function withPrimary(assignees: readonly string[], primary: string): { assignees: string[]; owner_id: string } {
  return { assignees: [...assignees], owner_id: assignees.includes(primary) ? primary : (assignees[0] ?? "") };
}

/** The "For" picker: one value for a client (org:<id>) or an internal project (int:<id>). */
export function forValue(t: {
  kind: "client" | "internal";
  organization_id: string | null;
  internal_project_id: string | null;
}): string {
  if (t.kind === "client") return t.organization_id ? `org:${t.organization_id}` : "";
  return t.internal_project_id ? `int:${t.internal_project_id}` : "";
}
export function parseFor(value: string): {
  kind: "client" | "internal";
  organization_id: string | null;
  internal_project_id: string | null;
} {
  if (value.startsWith("int:")) return { kind: "internal", organization_id: null, internal_project_id: value.slice(4) };
  if (value.startsWith("org:")) return { kind: "client", organization_id: value.slice(4), internal_project_id: null };
  return { kind: "client", organization_id: null, internal_project_id: null };
}
