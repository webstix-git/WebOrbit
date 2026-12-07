import { describe, expect, it } from "vitest";
import type { Stage } from "./api";
import { byStage, currentStage, hoursState, hoursToMinutes, minutesToHours, progress, timeline } from "./lib";

const stage = (id: string, sort_order: number, on_timeline = true): Stage => ({
  id,
  brand_id: "webstix",
  name: id,
  color: "slate",
  sort_order,
  client_visible: true,
  on_timeline,
  is_active: true,
});
const stages = [stage("info", 10), stage("draft", 30), stage("launch", 80), stage("comms", 90, false)];
const d = (stage_id: string | null, status: "not_started" | "completed", sort_order = 100) => ({
  stage_id,
  status,
  sort_order,
});

describe("projects lib", () => {
  it("progress is completed ÷ all", () => {
    expect(progress(0, 0)).toBe(0);
    expect(progress(1, 3)).toBe(33);
    expect(progress(6, 6)).toBe(100);
  });

  it("hours: the high figure wins over the deliverable estimates", () => {
    expect(hoursState(90, 0, null).state).toBe("none");
    expect(hoursState(60, 120, null)).toEqual({ limit: 120, percent: 50, state: "ok" });
    expect(hoursState(110, 120, null).state).toBe("near");
    expect(hoursState(130, 120, null).state).toBe("over");
    expect(hoursState(130, 120, 600).state).toBe("ok");
  });

  it("current stage = first open deliverable in stage order", () => {
    expect(currentStage([d("launch", "not_started"), d("draft", "not_started")], stages)).toBe("draft");
    expect(currentStage([d("info", "completed"), d("launch", "not_started")], stages)).toBe("launch");
    expect(currentStage([d("info", "completed")], stages)).toBeNull();
  });

  it("timeline marks done, current and to do; skips stages that are not used or not on the timeline", () => {
    const steps = timeline(
      [d("info", "completed"), d("draft", "not_started"), d("launch", "not_started"), d("comms", "not_started")],
      stages,
    );
    expect(steps.map((s) => [s.stage.id, s.state])).toEqual([
      ["info", "done"],
      ["draft", "current"],
      ["launch", "todo"],
    ]);
    // a later stage that is already finished shows as done
    const later = timeline([d("info", "not_started"), d("draft", "completed"), d("launch", "not_started")], stages);
    expect(later.map((s) => s.state)).toEqual(["current", "done", "todo"]);
  });

  it("groups by stage in order, loose ones last", () => {
    const groups = byStage(
      [d("launch", "not_started", 2), d(null, "not_started"), d("info", "not_started", 1)],
      stages,
    );
    expect(groups.map((g) => g.stage?.id ?? null)).toEqual(["info", "launch", null]);
  });

  it("hours text ↔ minutes", () => {
    expect(hoursToMinutes("1.5")).toBe(90);
    expect(hoursToMinutes("")).toBeNull();
    expect(hoursToMinutes("x")).toBeNull();
    expect(minutesToHours(90)).toBe("1.5");
    expect(minutesToHours(null)).toBe("");
  });
});
