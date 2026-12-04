/**
 * Mock data for the board demo. Shapes mirror the tables we expect to have in
 * Supabase later (members, clients, tasks, time_logs, day_plans), so swapping
 * these constants for queries should be mostly mechanical.
 */

export interface Member {
  id: string;
  name: string;
  role: string;
}

export interface Client {
  id: string;
  name: string;
}

export interface TimeLog {
  id: string;
  date: string; // ISO yyyy-mm-dd
  memberId: string;
  note: string;
  minutes: number;
}

export interface DayPlan {
  date: string;
  minutes: number;
}

export type ProjectType = "client" | "internal";

export const CURRENT_USER: Member = { id: "m-meera", name: "Meera Joshi", role: "Project Manager" };

export const members: Member[] = [
  { id: "m-anita", name: "Anita Sharma", role: "Front-end Developer" },
  { id: "m-david", name: "David Miller", role: "WordPress Developer" },
  { id: "m-priya", name: "Priya Natarajan", role: "UI/UX Designer" },
  { id: "m-kevin", name: "Kevin O'Brien", role: "Back-end Developer" },
  { id: "m-sara", name: "Sara Lindqvist", role: "QA Engineer" },
  { id: "m-arjun", name: "Arjun Mehta", role: "Full-stack Developer" },
  { id: "m-emily", name: "Emily Carter", role: "SEO Specialist" },
  { id: "m-rahul", name: "Rahul Iyer", role: "DevOps Engineer" },
];

export const clients: Client[] = [
  { id: "c-northwind", name: "Northwind Dental Group" },
  { id: "c-lakeshore", name: "Lakeshore Realty" },
  { id: "c-harbor", name: "Harbor & Pine Law" },
  { id: "c-prairie", name: "Prairie Bloom Florists" },
  { id: "c-summit", name: "Summit Outdoor Supply" },
];

export const internalProjects = [
  { id: "i-weborbit", name: "WebOrbit Portal" },
  { id: "i-website", name: "Webstix.com Refresh" },
  { id: "i-training", name: "Team Training" },
];

/** Sample task used to pre-fill the task screen for the demo. */
export const sampleTask = {
  name: "Homepage hero redesign & responsive fixes",
  description:
    "Rebuild the homepage hero with the new brand photography and booking CTA. Fix the mobile nav overlap reported on iOS Safari, and make sure the hero image is lazy-loaded with proper srcset sizes. Hand off to QA once the staging link is updated.",
  projectType: "client" as ProjectType,
  clientId: "c-northwind",
  internalProjectId: "i-weborbit",
  assigneeId: "m-anita",
  dueDate: "2026-12-08",
  approvedEstimateMinutes: 150,
  estimateApprovedBy: "Meera Joshi",
  needsTesting: true,
  timeLogs: [
    { id: "t1", date: "2026-12-01", memberId: "m-anita", note: "Reviewed brief, set up hero component & assets", minutes: 45 },
    { id: "t2", date: "2026-12-02", memberId: "m-anita", note: "Built responsive hero layout + srcset images", minutes: 70 },
    { id: "t3", date: "2026-12-03", memberId: "m-anita", note: "Fixed iOS Safari mobile nav overlap", minutes: 40 },
    { id: "t4", date: "2026-12-04", memberId: "m-anita", note: "Cross-browser checks, staging deploy", minutes: 30 },
  ] as TimeLog[],
  dayPlans: [
    { date: "2026-12-04", minutes: 60 },
    { date: "2026-12-03", minutes: 45 },
    { date: "2026-12-02", minutes: 60 },
    { date: "2026-12-01", minutes: 45 },
  ] as DayPlan[],
};

export const TODAY = "2026-12-04";

/* ------------------------------------------------------------------ */
/* Weekly report                                                       */
/* ------------------------------------------------------------------ */

export interface WeeklyRow {
  member: Member;
  approvedEstimate: number; // minutes
  billable: number;
  nonBillable: number;
  internalBillable: number;
}

/** mulberry32 – small deterministic PRNG so the demo numbers are stable. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Round to 5-minute blocks so numbers look like real logs. */
const r5 = (n: number) => Math.round(n / 5) * 5;

export function getWeeklyReport(weekOffset: number): WeeklyRow[] {
  return members.map((member, i) => {
    const rand = seeded((weekOffset + 100) * 97 + i * 31 + 7);
    const approvedEstimate = r5((24 + rand() * 14) * 60);
    const internalShare = member.role.includes("DevOps") ? 0.55 : rand() * 0.3;
    const withinEstimate = approvedEstimate * (0.82 + rand() * 0.18);
    const internalBillable = r5(withinEstimate * internalShare);
    const billable = r5(withinEstimate - internalBillable);
    const nonBillable = rand() < 0.25 ? 0 : r5(rand() * 6 * 60);
    return { member, approvedEstimate, billable, nonBillable, internalBillable };
  });
}

/** Monday of the week containing TODAY, shifted by offset weeks. */
export function weekRange(weekOffset: number) {
  const d = new Date(TODAY + "T00:00:00");
  const day = (d.getDay() + 6) % 7; // Mon = 0
  const start = new Date(d);
  start.setDate(d.getDate() - day + weekOffset * 7);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start, end };
}
