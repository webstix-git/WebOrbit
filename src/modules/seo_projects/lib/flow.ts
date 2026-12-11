/**
 * The sales-rep flow on estimates (pure; tested in flow.test.ts):
 * what to do next for each status, when a sent estimate needs a follow-up, possible duplicate clients
 * when adding a prospect, and which package features differ (Compare view).
 */
import type { EstimateStatus } from "../api";

/** Days without an answer before a sent estimate asks for a follow-up. */
export const FOLLOW_UP_DAYS = 3;
const DAY = 86_400_000;

/** Whole days since `iso` (0 for the same day, never negative). */
export function daysSince(iso: string | null, now = Date.now()): number {
  if (!iso) return 0;
  return Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY));
}

/**
 * A sent estimate needs a follow-up once it has waited FOLLOW_UP_DAYS. `sentAt` is the estimate's updated_at:
 * marking it sent (or logging a follow-up, which marks it sent again) stamps it.
 */
export function followUpDue(status: EstimateStatus, sentAt: string | null, now = Date.now()): boolean {
  return status === "sent" && daysSince(sentAt, now) >= FOLLOW_UP_DAYS;
}

/** "today", "yesterday", "4 days ago" (whole days since). */
export function ago(iso: string | null, now = Date.now()): string {
  const d = daysSince(iso, now);
  return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
}

/**
 * The "What is next" line of an estimate (list and search). `at` is when it reached its status (updated_at);
 * `createdAt` and `projectCode` add detail where there is one.
 */
export function nextStepText(
  status: EstimateStatus,
  at: string | null,
  now = Date.now(),
  more: { createdAt?: string | null; projectCode?: string | null } = {},
): string {
  switch (status) {
    case "draft":
      return more.createdAt ? `Finish and send. Created ${ago(more.createdAt, now)}` : "Finish and send";
    case "sent": {
      const d = daysSince(at, now);
      if (d >= FOLLOW_UP_DAYS) return `Follow up. Last contact ${d} days ago`;
      return `Waiting. Sent ${ago(at, now)}`;
    }
    case "approved":
      return more.projectCode ? `${more.projectCode} started ${ago(at, now)}` : `Approved ${ago(at, now)}`;
    case "lost":
      return "Closed without a sale";
  }
}

// ---------- duplicate clients ----------

const STOP = new Set([
  "the",
  "and",
  "of",
  "inc",
  "llc",
  "ltd",
  "co",
  "corp",
  "company",
  "group",
  "services",
  "service",
  "&",
]);

/** Meaningful words of a business name: lower case, no punctuation, no legal or filler words. */
export function nameTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/['’]s\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t && !STOP.has(t));
}

/** "https://www.Example.com/x" → "example.com". */
export function hostOf(url: string | null | undefined): string {
  if (!url) return "";
  return url
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0];
}

export interface DupCandidate {
  id: string;
  name: string;
  website: string | null;
  market_id: string | null;
}
export interface DupMatch<T extends DupCandidate> {
  org: T;
  /** Why it matched, shown to the rep. */
  reason: "website" | "name";
}

/**
 * Existing clients that may be the business being added: same website, or every word of the shorter name is
 * the start of a word in the other ("Joe's Plumbing" ~ "Joes Plumbing & Heating LLC"). Website matches first.
 */
export function findDuplicates<T extends DupCandidate>(
  name: string,
  website: string,
  orgs: readonly T[],
): DupMatch<T>[] {
  const host = hostOf(website);
  const mine = nameTokens(name);
  const out: DupMatch<T>[] = [];
  for (const org of orgs) {
    if (host && hostOf(org.website) === host) {
      out.push({ org, reason: "website" });
      continue;
    }
    const theirs = nameTokens(org.name);
    if (!mine.length || !theirs.length) continue;
    const [short, long] = mine.length <= theirs.length ? [mine, theirs] : [theirs, mine];
    // a single short word ("a", "joe") alone is too weak a signal
    if (short.length === 1 && short[0].length < 4) continue;
    const hit = short.every((s) => long.some((l) => l.startsWith(s) || s.startsWith(l)));
    if (hit) out.push({ org, reason: "name" });
  }
  return out.toSorted((a, b) => Number(b.reason === "website") - Number(a.reason === "website")).slice(0, 5);
}

// ---------- package compare ----------

const norm = (s: string) => s.trim().toLowerCase();

/** Features every package has (listed once) and, per package, the ones that make it different. */
export function splitFeatures<T extends { id: string; features: string[] }>(
  packages: readonly T[],
): { common: string[]; differing: Map<string, string[]> } {
  const sets = packages.map((p) => new Set(p.features.map(norm)));
  const first = packages[0]?.features ?? [];
  const common = packages.length > 1 ? first.filter((f) => sets.every((s) => s.has(norm(f)))) : [];
  const commonSet = new Set(common.map(norm));
  const differing = new Map(packages.map((p) => [p.id, p.features.filter((f) => !commonSet.has(norm(f)))]));
  return { common, differing };
}
