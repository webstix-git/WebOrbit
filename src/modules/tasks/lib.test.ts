import { describe, expect, it } from "vitest";
import { formatShort } from "@/lib/utils";
import {
  addDays,
  dayLoad,
  dayVariance,
  isOnDay,
  parseDuration,
  searchTerm,
  signed,
  suggestedPlan,
  timeTotals,
  todayIn,
  typeLinks,
  weekDays,
  weekStart,
  withPrimary,
} from "./lib";

describe("tasks time maths", () => {
  it("matches the Task Details screenshot: billable 2h 30m, logged 3h 5m -> overrun 35m", () => {
    const logs = [
      { work_date: "2026-12-04", planned_minutes: 60, actual_minutes: 30 },
      { work_date: "2026-12-03", planned_minutes: 45, actual_minutes: 40 },
      { work_date: "2026-12-02", planned_minutes: 60, actual_minutes: 70 },
      { work_date: "2026-12-01", planned_minutes: 45, actual_minutes: 45 },
    ];
    const t = timeTotals(150, logs);
    expect(formatShort(t.logged)).toBe("3h 5m");
    expect(t.overrun).toBe(35);
    expect(t.within).toBe(150);
    expect(t.planned).toBe(210);
    expect(t.days).toBe(4);
    expect(Math.round(t.markPct!)).toBe(81);
    expect(signed(t.logged - t.planned, formatShort)).toBe("−25m");
    expect(signed(dayVariance(logs[2]), formatShort)).toBe("+10m");
  });
  it("no overrun inside billable, and none until billable is set", () => {
    expect(timeTotals(120, [{ planned_minutes: 0, actual_minutes: 60 }]).overrun).toBe(0);
    const none = timeTotals(0, [{ planned_minutes: 0, actual_minutes: 60 }]);
    expect(none.overrun).toBe(0);
    expect(none.withinPct).toBe(100);
    expect(none.markPct).toBeNull();
  });
});

describe("parseDuration", () => {
  it.each([
    ["2h 30m", 150],
    ["2h", 120],
    ["45m", 45],
    ["1.5", 90],
    ["1:15", 75],
    ["", 0],
    ["abc", null],
  ])("%s -> %s", (raw, expected) => expect(parseDuration(raw)).toBe(expected));
});

describe("dates", () => {
  it("today in a timezone", () => {
    const at = new Date("2026-12-05T03:00:00Z");
    expect(todayIn("America/Chicago", at)).toBe("2026-12-04");
    expect(todayIn("Asia/Kolkata", at)).toBe("2026-12-05");
  });
  it("adds days and finds Monday", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekStart("2026-12-06")).toBe("2026-11-30");
    expect(weekStart("2026-11-30")).toBe("2026-11-30");
  });
});

describe("boards", () => {
  const base = { owner_id: "a", task_assignees: [{ profile_id: "b" }], completed_at: null };
  it("a person's day", () => {
    const open = { ...base, status: "not_started" as const, scheduled_on: "2026-12-05" };
    expect(isOnDay(open, "a", "2026-12-06", false)).toBe(true); // carried over
    expect(isOnDay(open, "b", "2026-12-06", false)).toBe(true); // assignee
    expect(isOnDay(open, "c", "2026-12-06", false)).toBe(false);
    expect(isOnDay(open, "c", "2026-12-06", true)).toBe(true); // has a day log
    expect(isOnDay({ ...open, scheduled_on: "2026-12-07" }, "a", "2026-12-06", false)).toBe(false); // future
    const done = {
      ...base,
      status: "completed" as const,
      scheduled_on: "2026-12-01",
      completed_at: "2026-12-06T10:00:00Z",
    };
    expect(isOnDay(done, "a", "2026-12-06", false)).toBe(true);
    expect(isOnDay(done, "a", "2026-12-07", false)).toBe(false);
  });
  it("week days", () => {
    expect(weekDays("2026-11-30", false)).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
    expect(weekDays("2026-11-30", true)).toHaveLength(7);
  });
  it("day load and suggested hours", () => {
    const load = dayLoad(
      [
        { planned_minutes: 300, actual_minutes: 60 },
        { planned_minutes: 240, actual_minutes: 0 },
      ],
      480,
    );
    expect(load).toMatchObject({ planned: 540, actual: 60, free: 0, over: 60, pct: 100 });
    expect(suggestedPlan(0, 480)).toBe(60);
    expect(suggestedPlan(150, 90)).toBe(90);
    expect(suggestedPlan(50, 480)).toBe(60);
    expect(suggestedPlan(150, 0)).toBe(150);
  });
});

describe("task form helpers", () => {
  it("primary person: kept when still picked, else the first one", () => {
    expect(withPrimary(["a", "b"], "b")).toEqual({ assignees: ["a", "b"], owner_id: "b" });
    expect(withPrimary(["c", "a"], "b")).toEqual({ assignees: ["c", "a"], owner_id: "c" });
    expect(withPrimary([], "b").owner_id).toBe("");
  });
  it("task type link: the module the picked type opens", () => {
    const types = [
      { id: "p", links_to: "projects" as const },
      { id: "m", links_to: null },
    ];
    expect(typeLinks(types, "p")).toBe("projects");
    expect(typeLinks(types, "m")).toBeNull();
    expect(typeLinks(types, null)).toBeNull();
    expect(typeLinks(types, "gone")).toBeNull();
  });
});

describe("searchTerm (server search of older tasks)", () => {
  it("removes what would break the or=() filter and keeps domains and codes", () => {
    expect(searchTerm("  acme.com, (logo)  ")).toBe("acme.com logo");
    expect(searchTerm('WO-123 "x*%')).toBe("WO-123 x");
    expect(searchTerm("a\\b:c")).toBe("a b c");
  });
});
