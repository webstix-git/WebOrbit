/** Estimate pricing (ported from the MWF Estimator, tested in pricing.test.ts). Amounts are USD. */
export type BillingType = "monthly" | "one_time";

export interface PricedItem {
  billing_type: BillingType;
  quantity: number;
  term_months: number;
  start_offset: number;
  retail_price: number;
  /** Cost; 0 when the person may not see cost (the database never sends it). */
  wholesale_price: number;
}

export interface MonthRow {
  index: number;
  retail: number;
  wholesale: number;
}

const round = (n: number) => Math.round(n * 100) / 100;
const months = (it: PricedItem) => (it.billing_type === "one_time" ? 1 : Math.max(1, it.term_months));

/** Month-by-month schedule. One-time items bill in their start month; monthly items bill for `term_months`. */
export function monthlyBreakdown(items: PricedItem[]): MonthRow[] {
  const horizon = items.reduce((max, it) => Math.max(max, Math.max(0, it.start_offset) + months(it)), 0);
  const rows: MonthRow[] = Array.from({ length: horizon }, (_, index) => ({ index, retail: 0, wholesale: 0 }));
  for (const it of items) {
    const start = Math.max(0, it.start_offset);
    for (let m = start; m < start + months(it); m++) {
      rows[m].retail += it.retail_price * it.quantity;
      rows[m].wholesale += it.wholesale_price * it.quantity;
    }
  }
  return rows.map((r) => ({ ...r, retail: round(r.retail), wholesale: round(r.wholesale) }));
}

export interface Totals {
  oneTime: number;
  monthly: number;
  contractTotal: number;
  wholesaleTotal: number;
  margin: number;
}

export function estimateTotals(items: PricedItem[]): Totals {
  let oneTime = 0;
  let monthly = 0;
  let retailTotal = 0;
  let wholesaleTotal = 0;
  for (const it of items) {
    const line = it.retail_price * it.quantity;
    if (it.billing_type === "one_time") oneTime += line;
    else monthly += line;
    retailTotal += line * months(it);
    wholesaleTotal += it.wholesale_price * it.quantity * months(it);
  }
  return {
    oneTime: round(oneTime),
    monthly: round(monthly),
    contractTotal: round(retailTotal),
    wholesaleTotal: round(wholesaleTotal),
    margin: round(retailTotal - wholesaleTotal),
  };
}

export const lineTotal = (it: PricedItem) => round(it.retail_price * it.quantity * months(it));

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const money = (n: number) => usd.format(n || 0);
const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
/** On screen: "$450" when there are no cents, "$450.50" when there are. Proposals and emails keep money(). */
export const price = (n: number) => (Number.isInteger(n || 0) ? usdWhole.format(n || 0) : usd.format(n));

/** "Jan 2027" for month `offset` after the start month ("2027-01-01" or "2027-01"). */
export function monthLabel(startMonth: string, offset: number, style: "short" | "long" = "short"): string {
  const [y = 2026, m = 1] = startMonth.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + offset, 1)).toLocaleDateString("en-US", {
    month: style,
    year: "numeric",
    timeZone: "UTC",
  });
}

/** First day of the month as YYYY-MM-01. */
export function firstOfMonth(d: string | Date = new Date()): string {
  const date = typeof d === "string" ? new Date(`${d.slice(0, 7)}-01T00:00:00Z`) : d;
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

/** Replace {placeholders} in proposal text. Unknown keys are left as they are. */
export function fillPlaceholders(text: string, ctx: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => ctx[k] ?? m);
}

/** Numbers from the database (numeric arrives as string) to a PricedItem. */
export function toPriced(it: {
  billing_type: BillingType;
  quantity: number | string;
  term_months: number | string;
  start_offset: number | string;
  retail_price: number | string;
  wholesale_price?: number | string | null;
}): PricedItem {
  return {
    billing_type: it.billing_type,
    quantity: Number(it.quantity),
    term_months: Number(it.term_months),
    start_offset: Number(it.start_offset),
    retail_price: Number(it.retail_price),
    wholesale_price: Number(it.wholesale_price ?? 0),
  };
}
