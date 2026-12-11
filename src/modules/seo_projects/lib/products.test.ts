import { describe, expect, it } from "vitest";
import { groupProducts, siblingIds, togglePick } from "./products";

const plans = [
  { id: "basic", subcategory: "Management", default_term_months: 12, billing_type: "monthly" },
  { id: "ga4", subcategory: null, default_term_months: 1, billing_type: "one_time" },
  { id: "adv", subcategory: "management ", default_term_months: 12, billing_type: "monthly" },
  { id: "pro", subcategory: "Management", default_term_months: 6, billing_type: "monthly" },
];

describe("package groups", () => {
  it("groups Basic/Advanced/Pro under one subcategory", () =>
    expect(groupProducts(plans).map((g) => g.items.map((i) => i.id))).toEqual([["basic", "adv", "pro"], ["ga4"]]));
  it("picking one package removes the others in its group", () => {
    expect(siblingIds(plans, "adv")).toEqual(["basic", "pro"]);
    expect(siblingIds(plans, "ga4")).toEqual([]);
  });
  it("swapping a package keeps its term and start; toggling again removes it", () => {
    let picked = togglePick(plans, [], "basic");
    picked = picked.map((p) => ({ ...p, term_months: 24, start_offset: 2 }));
    picked = togglePick(plans, picked, "pro");
    expect(picked).toEqual([{ product_id: "pro", term_months: 24, start_offset: 2 }]);
    picked = togglePick(plans, picked, "ga4");
    expect(picked.map((p) => p.product_id)).toEqual(["pro", "ga4"]);
    expect(togglePick(plans, picked, "pro").map((p) => p.product_id)).toEqual(["ga4"]);
  });
});
