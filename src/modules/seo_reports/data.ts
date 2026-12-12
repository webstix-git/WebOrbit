import { api } from "@/modules/seo_projects/api";
import { loadLookups } from "@/modules/seo_projects/data";
import { monthLabel } from "@/modules/seo_projects/lib/pricing";
import { addMonths, schedule, termOf, todayIn } from "@/modules/seo_projects/lib/project";

export type ReportState = "late" | "due" | "shared" | "opened";

/** One line of SEO Reports: a project and one month of its monthly report. */
export interface ReportRow {
  key: string;
  orderId: string;
  client: string;
  code: string;
  /** First day of the report month (YYYY-MM-01). */
  month: string;
  monthText: string;
  state: ReportState;
  /** Due date (YYYY-MM-DD) and days late (0 when not late). */
  due: string;
  daysLate: number;
  /** For shared reports. */
  url?: string;
  sharedAt?: string;
  sharedBy?: string;
  openedBy?: string;
  openedAt?: string;
}

export interface ReportsData {
  rows: ReportRow[];
  late: number;
  dueSoon: number;
  sharedThisMonth: number;
  openedShare: { opened: number; shared: number };
}

const SOON_DAYS = 10;
const RECENT_DAYS = 60;

const dayDiff = (a: string, b: string) =>
  Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/**
 * Monthly reports of every active SEO project: each late month, the one due next, and what was shared in the last
 * two months (with who opened it). RLS limits it to the projects the person can see.
 */
export async function loadReports(timezone: string, now = new Date()): Promise<ReportsData> {
  const today = todayIn(timezone, now);
  const [orders, estimates, lookups] = await Promise.all([api.orders(), api.estimates(), loadLookups()]);
  void lookups;
  const active = orders.filter((o) => o.status !== "completed");
  const ids = active.map((o) => o.id);
  const [orgs, reports, views] = await Promise.all([
    api.orgsByIds([...new Set(active.map((o) => o.organization_id).filter((x): x is string => !!x))]),
    api.reportsFor(ids),
    api.reportViewsFor(ids).catch(() => []),
  ]);
  const rows: ReportRow[] = [];
  const recentFrom = todayIn(timezone, new Date(now.getTime() - RECENT_DAYS * 86_400_000));
  for (const o of active) {
    const e = estimates.find((x) => x.id === o.estimate_id);
    if (!e) continue;
    const mine = reports.filter((r) => r.order_id === o.id);
    const s = schedule({
      start: e.start_month,
      term: termOf(e.seo_estimate_items),
      today,
      reportDates: mine.map((r) => r.report_date),
    });
    const client = orgs.find((g) => g.id === o.organization_id)?.name ?? o.name ?? e.name;
    const base = { orderId: o.id, client, code: o.code };
    for (const m of s.months.filter((x) => x.state === "late"))
      rows.push({
        ...base,
        key: `${o.id}:${m.month}`,
        month: m.month,
        monthText: monthLabel(m.month, 0, "long"),
        state: "late",
        due: m.due,
        daysLate: dayDiff(today, m.due),
      });
    if (s.next && s.next.state === "due")
      rows.push({
        ...base,
        key: `${o.id}:${s.next.month}`,
        month: s.next.month,
        monthText: monthLabel(s.next.month, 0, "long"),
        state: "due",
        due: s.next.due,
        daysLate: 0,
      });
    // The month after the last one reported is not a report month yet before the contract starts: nothing to show.
    for (const r of mine.filter((x) => x.created_at.slice(0, 10) >= recentFrom)) {
      const v = views.filter((x) => x.report_id === r.id)[0];
      const month = `${r.report_date.slice(0, 7)}-01`;
      rows.push({
        ...base,
        key: `${o.id}:r:${r.id}`,
        month,
        monthText: monthLabel(month, 0, "long"),
        state: v ? "opened" : "shared",
        due: `${addMonths(month, 1).slice(0, 8)}05`,
        daysLate: 0,
        url: r.url,
        sharedAt: todayIn(timezone, new Date(r.created_at)),
        sharedBy: r.shared_by_name,
        openedBy: v?.display_name,
        openedAt: v ? todayIn(timezone, new Date(v.first_opened_at)) : undefined,
      });
    }
  }
  const order: Record<ReportState, number> = { late: 0, due: 1, shared: 2, opened: 2 };
  rows.sort(
    (a, b) =>
      order[a.state] - order[b.state] ||
      (a.state === "late" ? b.daysLate - a.daysLate : a.due.localeCompare(b.due)) ||
      a.client.localeCompare(b.client),
  );
  const monthStart = `${today.slice(0, 7)}`;
  const shared = rows.filter((r) => r.url);
  return {
    rows,
    late: rows.filter((r) => r.state === "late").length,
    dueSoon: rows.filter((r) => r.state === "due" && dayDiff(r.due, today) <= SOON_DAYS).length,
    sharedThisMonth: shared.filter((r) => r.sharedAt?.slice(0, 7) === monthStart).length,
    openedShare: { opened: shared.filter((r) => r.state === "opened").length, shared: shared.length },
  };
}

/** The SEO Reports card on All apps: how many reports are late. */
export async function reportsLauncherInfo(): Promise<{ badge?: string; note?: string }> {
  const d = await loadReports(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  return { badge: d.late ? `${d.late} late` : undefined, note: d.dueSoon ? `${d.dueSoon} due soon` : undefined };
}
