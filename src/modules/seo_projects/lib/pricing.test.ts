import { describe, expect, it } from "vitest";
import {
  estimateTotals,
  fillPlaceholders,
  firstOfMonth,
  lineTotal,
  monthLabel,
  monthlyBreakdown,
  toPriced,
  type PricedItem,
} from "./pricing";

const setup: PricedItem = {
  billing_type: "one_time",
  quantity: 1,
  term_months: 1,
  start_offset: 0,
  retail_price: 750,
  wholesale_price: 450,
};
const seo: PricedItem = {
  billing_type: "monthly",
  quantity: 1,
  term_months: 12,
  start_offset: 0,
  retail_price: 499,
  wholesale_price: 300,
};

describe("estimate pricing (same results as the old Estimator)", () => {
  it("bills one-time products only in their start month", () => {
    const rows = monthlyBreakdown([setup, seo]);
    expect(rows).toHaveLength(12);
    expect(rows[0].retail).toBe(1249);
    expect(rows[1].retail).toBe(499);
  });
  it("monthly products start at their offset month", () => {
    expect(monthlyBreakdown([{ ...seo, start_offset: 2, term_months: 3 }]).map((r) => r.retail)).toEqual([
      0, 0, 499, 499, 499,
    ]);
  });
  it("totals use retail for the client and cost for the margin", () => {
    const t = estimateTotals([setup, seo]);
    expect(t.oneTime).toBe(750);
    expect(t.monthly).toBe(499);
    expect(t.contractTotal).toBe(750 + 499 * 12);
    expect(t.margin).toBe(750 + 499 * 12 - (450 + 300 * 12));
    expect(lineTotal(seo)).toBe(5988);
  });
  it("two 12-month products from the approved sample proposal", () => {
    const items = [300, 2300].map((retail_price) => ({ ...seo, retail_price, wholesale_price: 0 }));
    expect(estimateTotals(items).contractTotal).toBe(31200);
    expect(monthlyBreakdown(items).map((r) => r.retail)).toEqual(Array(12).fill(2600));
  });
  it("fills proposal placeholders and leaves unknown ones", () =>
    expect(fillPlaceholders("Hi {client} in {market} {x}", { client: "Acme", market: "Madison" })).toBe(
      "Hi Acme in Madison {x}",
    ));
  it("labels months and first days in UTC", () => {
    expect(monthLabel("2026-11-01", 2)).toBe("Jan 2027");
    expect(firstOfMonth("2027-03-18")).toBe("2027-03-01");
  });
  it("reads numeric strings from the database", () =>
    expect(
      toPriced({ billing_type: "monthly", quantity: "1", term_months: "6", start_offset: "0", retail_price: "99.50" })
        .retail_price,
    ).toBe(99.5));
});
