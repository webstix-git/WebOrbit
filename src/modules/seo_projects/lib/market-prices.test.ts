import { describe, expect, it } from "vitest";
import { adjustBy, changedRows, copyFrom, marginPercent, priceProblem, rowsFor } from "./market-prices";

const products = [
  {
    id: "a",
    seo_product_prices: [
      { id: "pa1", market_id: "m1", is_enabled: true, retail: 250 },
      { id: "pa2", market_id: "m2", is_enabled: false, retail: 300 },
    ],
  },
  { id: "b", seo_product_prices: [{ id: "pb2", market_id: "m2", is_enabled: true, retail: 1050 }] },
];
const costs = new Map([
  ["pa1", 95],
  ["pb2", 420],
]);

const name = (id: string) => id.toUpperCase();

describe("market prices", () => {
  it("builds a market's rows; unpriced products start off and empty", () => {
    expect(rowsFor(products, "m1", costs)).toEqual([
      { product_id: "a", offered: true, retail: "250", wholesale: "95" },
      { product_id: "b", offered: false, retail: "", wholesale: "" },
    ]);
  });

  it("copies another market, switching off what it doesn't price", () => {
    const m1 = rowsFor(products, "m1", costs);
    expect(copyFrom(m1, products, "m2", costs)).toEqual([
      { product_id: "a", offered: false, retail: "300", wholesale: "95" },
      { product_id: "b", offered: true, retail: "1050", wholesale: "420" },
    ]);
    expect(copyFrom(rowsFor(products, "m2", costs), products, "m1", costs)[1].offered).toBe(false);
  });

  it("adjusts offered prices by a percentage, costs only when asked", () => {
    const rows = rowsFor(products, "m2", costs);
    expect(adjustBy(rows, 10, false)).toEqual([
      rows[0],
      { product_id: "b", offered: true, retail: "1155", wholesale: "420" },
    ]);
    expect(adjustBy(rows, -10, true)[1]).toMatchObject({ retail: "945", wholesale: "378" });
  });

  it("finds problems, margin and changes", () => {
    expect(priceProblem([{ product_id: "a", offered: true, retail: "", wholesale: "" }], name)).toMatch(/price for A/);
    expect(priceProblem([{ product_id: "a", offered: false, retail: "-1", wholesale: "" }], name)).toMatch(/numbers/);
    expect(priceProblem(rowsFor(products, "m1", costs), name)).toBeNull();
    expect(marginPercent({ product_id: "a", offered: true, retail: "250", wholesale: "95" })).toBe(62);
    expect(marginPercent({ product_id: "a", offered: true, retail: "250", wholesale: "" })).toBeNull();
    const saved = rowsFor(products, "m1", costs);
    expect(changedRows(saved, saved)).toEqual([]);
    expect(changedRows(adjustBy(saved, 10, false), saved).map((r) => r.product_id)).toEqual(["a"]);
  });
});
