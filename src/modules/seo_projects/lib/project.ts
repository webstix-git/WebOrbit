/**
 * The monthly rhythm of an SEO project: which month of the contract it is in, and which monthly reports are shared,
 * due or late. A month's report is due by the 5th of the next month. Months are "YYYY-MM-01" strings.
 */

export const REPORT_DUE_DAY = 5;

/** Months from a to b ("YYYY-MM…"), b - a. */
export function monthsBetween(a: string, b: string): number {
  const [ay, am] = a.split("-").map(Number);
  const [by, bm] = b.split("-").map(Number);
  return (by - ay) * 12 + (bm - am);
}

/** The month n months after m, as YYYY-MM-01. */
export function addMonths(m: string, n: number): string {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

/** Contract length: the longest monthly line (one-time lines do not count). At least one month. */
export function termOf(items: { billing_type: string; term_months: number | null }[]): number {
  return Math.max(1, ...items.filter((i) => i.billing_type === "monthly").map((i) => i.term_months ?? 1));
}

/** The report for month m is due on this date (YYYY-MM-DD). */
export const reportDue = (m: string) => `${addMonths(m, 1).slice(0, 8)}${String(REPORT_DUE_DAY).padStart(2, "0")}`;

export interface ReportMonth {
  month: string;
  /** Month of the contract, from 1. */
  n: number;
  due: string;
  state: "shared" | "due" | "late";
}

export interface Schedule {
  term: number;
  /** Month of the contract today: 0 before the start, never more than the term. */
  current: number;
  end: string;
  /** Oldest first. */
  months: ReportMonth[];
  late: ReportMonth[];
  /** The next report to share (the oldest one not shared), if any. */
  next: ReportMonth | null;
}

/**
 * Report months run from the start to this month (to the last contract month at most). A completed project stops at
 * the month it was completed in.
 */
export function schedule({
  start,
  term,
  today,
  reportDates,
  completedOn,
}: {
  start: string;
  term: number;
  /** YYYY-MM-DD in the person's time zone. */
  today: string;
  /** report_date of each report; a report counts for the month its date is in. */
  reportDates: string[];
  completedOn?: string | null;
}): Schedule {
  const end = addMonths(start, term - 1);
  const upTo = completedOn && completedOn < today ? completedOn : today;
  const last = Math.min(monthsBetween(start, upTo), term - 1);
  const shared = new Set(reportDates.map((d) => d.slice(0, 7)));
  const months: ReportMonth[] = [];
  for (let i = 0; i <= last; i++) {
    const month = addMonths(start, i);
    const due = reportDue(month);
    months.push({
      month,
      n: i + 1,
      due,
      state: shared.has(month.slice(0, 7)) ? "shared" : today > due ? "late" : "due",
    });
  }
  const current = Math.max(0, Math.min(monthsBetween(start, today) + 1, term));
  const late = months.filter((m) => m.state === "late");
  return { term, current, end, months, late, next: months.find((m) => m.state !== "shared") ?? null };
}

/** "Jan 5" (or "Jan 5, 2027" in another year) from YYYY-MM-DD. */
export function shortDate(d: string, today?: string): string {
  const date = new Date(`${d.slice(0, 10)}T00:00:00Z`);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
    ...(today && today.slice(0, 4) !== d.slice(0, 4) ? { year: "numeric" } : {}),
  });
}

/** Today as YYYY-MM-DD in a time zone. */
export function todayIn(timezone?: string, now = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: timezone || undefined });
}

/** "December" from YYYY-MM-01. */
export const monthName = (m: string) =>
  new Date(`${m.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });

export type NextTone = "late" | "done" | "plain";

/** The "What is next" line of a project (Projects list). */
export function projectNext({
  completed,
  completedOn,
  s,
  start,
  messages,
  lastMessage,
  today,
}: {
  completed: boolean;
  completedOn: string;
  s: Schedule;
  start: string;
  messages: number;
  lastMessage: string;
  today: string;
}): { text: string; tone: NextTone } {
  if (completed) return { text: `Completed ${shortDate(completedOn, today)}`, tone: "done" };
  if (s.late.length) return { text: `${monthName(s.late[0].month)} report is late`, tone: "late" };
  if (!messages) return { text: "Post a kickoff message", tone: "plain" };
  if (s.next) return { text: `${monthName(s.next.month)} report due ${shortDate(s.next.due, today)}`, tone: "plain" };
  if (s.current === 0) return { text: `Starts ${monthName(start)}`, tone: "plain" };
  return { text: lastMessage ? `Last message ${lastMessage}` : "All reports are in", tone: "plain" };
}
