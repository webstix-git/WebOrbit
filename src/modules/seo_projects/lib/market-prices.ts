/** Pricing page helpers (one market's prices as an editable list). Tested in market-prices.test.ts. */

export interface PriceSource {
  id: string;
  seo_product_prices: { id: string; market_id: string | null; is_enabled: boolean; retail: number }[];
}

/** One product's price in the market being edited. Text fields hold what the person typed. */
export interface PriceRowDraft {
  product_id: string;
  offered: boolean;
  retail: string;
  wholesale: string;
}

const text = (n: number | undefined) => (n === undefined ? "" : String(n));

/** The rows for a market: a product without a price there starts switched off and empty. */
export function rowsFor(products: PriceSource[], market: string | null, costs: Map<string, number>): PriceRowDraft[] {
  return products.map((p) => {
    const pr = p.seo_product_prices.find((x) => x.market_id === market);
    return {
      product_id: p.id,
      offered: pr?.is_enabled ?? false,
      retail: pr ? text(pr.retail) : "",
      wholesale: pr ? text(costs.get(pr.id)) : "",
    };
  });
}

/** Take another market's offer, prices and costs (products it has no price for are switched off). */
export function copyFrom(
  rows: PriceRowDraft[],
  products: PriceSource[],
  from: string | null,
  costs: Map<string, number>,
): PriceRowDraft[] {
  const source = rowsFor(products, from, costs);
  return rows.map((r) => {
    const s = source.find((x) => x.product_id === r.product_id);
    if (!s || s.retail === "") return { ...r, offered: false };
    return { ...r, offered: s.offered, retail: s.retail, wholesale: s.wholesale || r.wholesale };
  });
}

/** Change the prices of offered rows by a percentage (and costs too, when asked), rounded to whole dollars. */
export function adjustBy(rows: PriceRowDraft[], percent: number, alsoCost: boolean): PriceRowDraft[] {
  const f = 1 + percent / 100;
  const bump = (v: string) => (v === "" ? v : String(Math.max(0, Math.round(Number(v) * f))));
  return rows.map((r) =>
    r.offered ? { ...r, retail: bump(r.retail), wholesale: alsoCost ? bump(r.wholesale) : r.wholesale } : r,
  );
}

const badNumber = (v: string) => v !== "" && !(Number(v) >= 0);

/** First problem, or null: an offered product needs a price; numbers can't be negative. */
export function priceProblem(rows: PriceRowDraft[], nameOf: (id: string) => string): string | null {
  for (const r of rows) {
    if (r.offered && r.retail === "") return `Enter a price for ${nameOf(r.product_id)}, or switch it off.`;
    if (badNumber(r.retail) || badNumber(r.wholesale)) return `Check the numbers for ${nameOf(r.product_id)}.`;
  }
  return null;
}

/** Margin as a whole percentage of the price, or null when it can't be worked out. */
export function marginPercent(r: PriceRowDraft): number | null {
  const retail = Number(r.retail);
  if (r.retail === "" || r.wholesale === "" || !(retail > 0)) return null;
  return Math.round(((retail - Number(r.wholesale)) / retail) * 100);
}

/** Rows that differ from the saved ones (only these are written). */
export function changedRows(rows: PriceRowDraft[], saved: PriceRowDraft[]): PriceRowDraft[] {
  return rows.filter((r) => {
    const s = saved.find((x) => x.product_id === r.product_id);
    return !s || s.offered !== r.offered || s.retail !== r.retail || s.wholesale !== r.wholesale;
  });
}
