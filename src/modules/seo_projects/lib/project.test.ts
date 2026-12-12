import { describe, expect, it } from "vitest";
import { addMonths, monthsBetween, projectNext, reportDue, schedule, shortDate, termOf } from "./project";

describe("project schedule", () => {
  it("counts months", () => {
    expect(monthsBetween("2026-10-01", "2027-01-15")).toBe(3);
    expect(addMonths("2026-11-01", 3)).toBe("2027-02-01");
    expect(reportDue("2026-12-01")).toBe("2027-01-05");
  });

  it("uses the longest monthly line as the term", () => {
    expect(
      termOf([
        { billing_type: "monthly", term_months: 6 },
        { billing_type: "monthly", term_months: 12 },
        { billing_type: "one_time", term_months: 24 },
      ]),
    ).toBe(12);
    expect(termOf([{ billing_type: "one_time", term_months: null }])).toBe(1);
  });

  it("marks shared, due and late months", () => {
    const s = schedule({
      start: "2026-09-01",
      term: 12,
      today: "2026-12-11",
      reportDates: ["2026-09-01", "2026-11-03"],
    });
    expect(s.current).toBe(4);
    expect(s.months.map((m) => m.state)).toEqual(["shared", "late", "shared", "due"]);
    expect(s.late.map((m) => m.month)).toEqual(["2026-10-01"]);
    expect(s.next?.month).toBe("2026-10-01");
    expect(s.end).toBe("2027-08-01");
  });

  it("is not late on the due day itself", () => {
    const s = schedule({ start: "2026-11-01", term: 6, today: "2026-12-05", reportDates: [] });
    expect(s.months[0].state).toBe("due");
  });

  it("has no months before the start", () => {
    const s = schedule({ start: "2027-01-01", term: 6, today: "2026-12-11", reportDates: [] });
    expect(s.current).toBe(0);
    expect(s.months).toEqual([]);
    expect(s.next).toBeNull();
  });

  it("stops at the end of the contract and at completion", () => {
    expect(schedule({ start: "2026-01-01", term: 3, today: "2026-12-11", reportDates: [] }).months).toHaveLength(3);
    const done = schedule({
      start: "2026-06-01",
      term: 12,
      today: "2026-12-11",
      reportDates: [],
      completedOn: "2026-08-20",
    });
    expect(done.months.map((m) => m.month)).toEqual(["2026-06-01", "2026-07-01", "2026-08-01"]);
  });

  it("writes short dates", () => {
    expect(shortDate("2027-01-05", "2026-12-11")).toBe("Jan 5, 2027");
    expect(shortDate("2026-12-05", "2026-12-11")).toBe("Dec 5");
  });
});

const s = (dates: string[]) => schedule({ start: "2026-09-01", term: 12, today: "2026-12-11", reportDates: dates });

describe("project next step", () => {
  const base = { start: "2026-09-01", today: "2026-12-11", completedOn: "", lastMessage: "today" };
  it("puts a late report first", () => {
    expect(projectNext({ ...base, completed: false, s: s([]), messages: 0 })).toEqual({
      text: "September report is late",
      tone: "late",
    });
  });
  it("asks for a kickoff message, then the next report", () => {
    const ok = s(["2026-09-01", "2026-10-01", "2026-11-01"]);
    expect(projectNext({ ...base, completed: false, s: ok, messages: 0 }).text).toBe("Post a kickoff message");
    expect(projectNext({ ...base, completed: false, s: ok, messages: 2 }).text).toBe("December report due Jan 5, 2027");
  });
  it("says when it was completed", () => {
    expect(projectNext({ ...base, completed: true, completedOn: "2026-12-01", s: s([]), messages: 1 })).toEqual({
      text: "Completed Dec 1",
      tone: "done",
    });
  });
});
