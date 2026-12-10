import type { BadgeTone } from "@/components/ui/badge";
import type { Approval, Deliverable, DeliverableStatus, ProjectType, Stage, Summary } from "./api";

export const TYPES: Record<ProjectType, string> = {
  website_quick: "Website (Next.js)",
  website_regular: "Website (Regular)",
  seo: "SEO",
  internal: "Internal",
};

/** Types offered for new projects. "SEO" is retired: an approved order in SEO Projects is the SEO project. */
export const NEW_TYPES = (Object.keys(TYPES) as ProjectType[]).filter((t) => t !== "seo");

/** The old app's four deliverable statuses. */
export const DELIVERABLE_STATUS: Record<DeliverableStatus, { label: string; tone: BadgeTone }> = {
  not_started: { label: "Yet to start", tone: "neutral" },
  in_progress: { label: "In progress", tone: "blue" },
  waiting: { label: "Waiting", tone: "amber" },
  completed: { label: "Completed", tone: "green" },
};

export const APPROVAL: Record<Approval, { label: string; tone: BadgeTone } | null> = {
  none: null,
  requested: { label: "Approval requested", tone: "amber" },
  approved: { label: "Approved", tone: "green" },
  changes_requested: { label: "Changes requested", tone: "violet" },
};

/** Stage and status colours are names, mapped to badge tones (no hex colours in modules). */
const TONES: Record<string, BadgeTone> = {
  slate: "neutral",
  blue: "blue",
  cyan: "blue",
  violet: "violet",
  amber: "amber",
  orange: "amber",
  green: "green",
  emerald: "green",
  brand: "brand",
};
export const COLORS = Object.keys(TONES);
export const toneOf = (color: string | null | undefined): BadgeTone => TONES[color ?? ""] ?? "neutral";

/** Completed ÷ all deliverables, as a whole percent (0 when there are none). */
export function progress(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

/**
 * Hours against the estimate. The approved high figure (when set) is the limit; otherwise the
 * deliverable estimates. "over" = past the limit, "near" = 90% or more.
 */
export function hoursState(
  logged: number,
  estimate: number,
  high: number | null,
): { limit: number; percent: number; state: "none" | "ok" | "near" | "over" } {
  const limit = high ?? estimate;
  if (!limit) return { limit: 0, percent: 0, state: "none" };
  const percent = Math.round((logged / limit) * 100);
  return { limit, percent, state: logged > limit ? "over" : percent >= 90 ? "near" : "ok" };
}

/** The project's stage: the stage of its first deliverable that is not completed, in stage order. */
export function currentStage(
  deliverables: readonly Pick<Deliverable, "stage_id" | "status" | "sort_order">[],
  stages: readonly Pick<Stage, "id" | "sort_order">[],
): string | null {
  const order = new Map(stages.map((s) => [s.id, s.sort_order]));
  const open = deliverables
    .filter((d) => d.status !== "completed")
    .toSorted(
      (a, b) =>
        (order.get(a.stage_id ?? "") ?? 1e9) - (order.get(b.stage_id ?? "") ?? 1e9) || a.sort_order - b.sort_order,
    );
  return open[0]?.stage_id ?? null;
}

/** Group deliverables by stage, stages in order; deliverables without a stage last. */
export function byStage<T extends Pick<Deliverable, "stage_id" | "sort_order">>(
  deliverables: readonly T[],
  stages: readonly Stage[],
): { stage: Stage | null; items: T[] }[] {
  const groups = stages
    .toSorted((a, b) => a.sort_order - b.sort_order)
    .map((stage) => ({ stage: stage as Stage | null, items: deliverables.filter((d) => d.stage_id === stage.id) }))
    .filter((g) => g.items.length > 0);
  const loose = deliverables.filter((d) => !d.stage_id || !stages.some((s) => s.id === d.stage_id));
  if (loose.length) groups.push({ stage: null, items: loose });
  for (const g of groups) g.items.sort((a, b) => a.sort_order - b.sort_order);
  return groups;
}

/**
 * Timeline steps: stages on the timeline that the project uses. A stage whose deliverables are all completed is
 * done (even after the current one, e.g. an approved first draft); the current stage is the first open one.
 */
export function timeline(
  deliverables: readonly Pick<Deliverable, "stage_id" | "status" | "sort_order">[],
  stages: readonly Stage[],
): { stage: Stage; state: "done" | "current" | "todo" }[] {
  const current = currentStage(deliverables, stages);
  const used = stages
    .filter((s) => s.on_timeline && deliverables.some((d) => d.stage_id === s.id))
    .toSorted((a, b) => a.sort_order - b.sort_order);
  const currentOrder = stages.find((s) => s.id === current)?.sort_order ?? Infinity;
  return used.map((stage) => ({
    stage,
    state:
      stage.id === current
        ? "current"
        : stage.sort_order < currentOrder ||
            deliverables.filter((d) => d.stage_id === stage.id).every((d) => d.status === "completed")
          ? "done"
          : "todo",
  }));
}

/** Hours → minutes from a text box ("1.5" → 90); null when empty or invalid. */
export function hoursToMinutes(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 60) : null;
}
export const minutesToHours = (m: number | null | undefined): string =>
  m == null ? "" : String(Math.round((m / 60) * 100) / 100);

export const emptySummary = (id: string): Summary => ({
  project_id: id,
  logged_minutes: 0,
  estimate_minutes: 0,
  deliverables_total: 0,
  deliverables_done: 0,
  stage_id: null,
  last_activity_at: null,
});
