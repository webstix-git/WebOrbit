import { describe, expect, it } from "vitest";
import {
  daysSince,
  findDuplicates,
  followUpDue,
  hostOf,
  nameTokens,
  nextStepText,
  parseFeature,
  specRows,
  specSummary,
  splitFeatures,
} from "./flow";

const NOW = new Date("2026-12-11T15:00:00Z").getTime();
const ago = (days: number) => new Date(NOW - days * 86_400_000 - 60_000).toISOString();

describe("follow-ups", () => {
  it("counts whole days", () => {
    expect(daysSince(ago(0), NOW)).toBe(0);
    expect(daysSince(ago(2), NOW)).toBe(2);
    expect(daysSince(null, NOW)).toBe(0);
  });
  it("is due after 3 days, only when sent", () => {
    expect(followUpDue("sent", ago(2), NOW)).toBe(false);
    expect(followUpDue("sent", ago(3), NOW)).toBe(true);
    expect(followUpDue("draft", ago(10), NOW)).toBe(false);
    expect(followUpDue("lost", ago(10), NOW)).toBe(false);
  });
  it("says what is next", () => {
    expect(nextStepText("draft", null, NOW, { createdAt: ago(1) })).toBe("Finish and send. Created yesterday");
    expect(nextStepText("sent", ago(0), NOW)).toBe("Waiting. Sent today");
    expect(nextStepText("sent", ago(1), NOW)).toBe("Waiting. Sent yesterday");
    expect(nextStepText("sent", ago(4), NOW)).toBe("Follow up. Last contact 4 days ago");
    expect(nextStepText("approved", ago(18), NOW, { projectCode: "PRJ-1003" })).toBe("PRJ-1003 started 18 days ago");
    expect(nextStepText("lost", ago(2), NOW)).toBe("Closed without a sale");
    expect(nextStepText("lost", ago(2), NOW, { lostReason: "Price too high" })).toBe("Price too high");
  });
});

describe("duplicate clients", () => {
  const orgs = [
    { id: "1", name: "Joe's Plumbing & Heating LLC", website: "https://www.joesplumbing.com/", market_id: "m1" },
    { id: "2", name: "Riverside Dental", website: null, market_id: "m2" },
    { id: "3", name: "The Coffee Co", website: "coffee.example", market_id: null },
  ];
  it("cleans names and hosts", () => {
    expect(nameTokens("The Joe's Plumbing, Inc.")).toEqual(["joe", "plumbing"]);
    expect(hostOf("HTTPS://www.Example.com/about")).toBe("example.com");
  });
  it("matches by name words", () => {
    expect(findDuplicates("Joes plumbing", "", orgs).map((m) => m.org.id)).toEqual(["1"]);
    expect(findDuplicates("riverside dent", "", orgs).map((m) => m.org.id)).toEqual(["2"]);
  });
  it("matches by website, first", () => {
    const m = findDuplicates("Something else", "joesplumbing.com", orgs);
    expect(m).toHaveLength(1);
    expect(m[0].reason).toBe("website");
  });
  it("ignores weak or unrelated names", () => {
    expect(findDuplicates("Joe", "", orgs)).toEqual([]);
    expect(findDuplicates("Lakeside Auto", "", orgs)).toEqual([]);
    expect(findDuplicates("The Company", "", orgs)).toEqual([]);
  });
});

describe("package compare", () => {
  it("lists shared features once and the rest per package", () => {
    const { common, differing } = splitFeatures([
      { id: "a", features: ["GBP optimization", "1 GBP post per month", "Reporting"] },
      { id: "b", features: ["GBP optimization", "2 GBP posts per month", "Reporting", "Keyword tracking"] },
    ]);
    expect(common).toEqual(["GBP optimization", "Reporting"]);
    expect(differing.get("a")).toEqual(["1 GBP post per month"]);
    expect(differing.get("b")).toEqual(["2 GBP posts per month", "Keyword tracking"]);
  });
  it("has nothing in common for a single package", () => {
    expect(splitFeatures([{ id: "a", features: ["x"] }]).common).toEqual([]);
  });
});

describe("package comparison rows", () => {
  const pk = [
    {
      id: "b",
      features: [
        "GBP optimization",
        "1 GBP post per month",
        "Up to 5 review responses",
        "Google review requests every 6 months",
      ],
    },
    {
      id: "a",
      features: [
        "GBP optimization",
        "2 GBP posts per month",
        "Up to 10 review responses",
        "Google review requests every 3 months",
        "Review digest",
        "Keyword tracking (15)",
        "1 additional listing / citation effort",
      ],
    },
    {
      id: "p",
      features: [
        "GBP optimization",
        "Review digest",
        "Keyword tracking (15)",
        "3 GBP posts per month",
        "Up to 15 review responses",
        "Monthly Google review requests",
        "2 additional listing / citation efforts",
      ],
    },
  ];
  it("reads topic and value from a feature line", () => {
    expect(parseFeature("Up to 5 review responses")).toEqual({ label: "Review responses", value: "Up to 5" });
    expect(parseFeature("1 GBP post per month")).toEqual({ label: "GBP post", value: "1 a month" });
    expect(parseFeature("Monthly Google review requests")).toEqual({
      label: "Google review requests",
      value: "Monthly",
    });
    expect(parseFeature("Review digest")).toEqual({ label: "Review digest", value: null });
    expect(parseFeature("Keyword tracking (15)")).toEqual({ label: "Keyword tracking", value: "15 keywords" });
    expect(parseFeature("2 additional listing / citation efforts")).toEqual({
      label: "Additional listing / citation efforts",
      value: "2 efforts",
    });
  });
  it("groups the differing features of packages by topic", () => {
    const rows = specRows(pk);
    expect(rows.map((r) => r.label)).toEqual([
      "GBP posts",
      "Review responses",
      "Google review requests",
      "Review digest",
      "Keyword tracking",
      "Additional listing / citation efforts",
    ]);
    expect([...rows[2].cells.values()]).toEqual(["Every 6 months", "Every 3 months", "Monthly"]);
    expect([...rows[3].cells.values()]).toEqual([null, true, true]);
    expect(specSummary(rows, "b")).toBe(
      "GBP posts: 1 a month, review responses: up to 5, Google review requests: every 6 months",
    );
  });
});
