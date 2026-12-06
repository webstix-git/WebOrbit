import { describe, expect, it } from "vitest";
import { formatShort } from "@/lib/utils";
import { addDays, dayVariance, parseDuration, signed, timeTotals, todayIn, weekStart } from "./lib";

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
