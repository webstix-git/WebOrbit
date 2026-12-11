import { Layers, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Item } from "../api";
import { estimateTotals, lineTotal, monthLabel, monthlyBreakdown, price, toPriced } from "../lib/pricing";

/** Card heading used on the estimate and project pages: icon tile, title, one line under it. */
export function SectionHead({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <span className="ui-section-icon grid size-10 shrink-0 place-items-center rounded-xl border border-ink-200 bg-white text-ink-600">
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="font-display text-xl font-bold text-ink-900">{title}</h2>
        {description && <p className="text-sm text-ink-500">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/** Investment lines and the month-by-month chart of an estimate (estimate and project pages). */
export function Investment({
  items,
  startMonth,
  costs,
}: {
  items: Item[];
  startMonth: string;
  /** Cost per item id, only for people allowed to see cost. */
  costs?: Map<string, number> | null;
}) {
  const priced = items.map((i) => toPriced({ ...i, wholesale_price: costs?.get(i.id) ?? 0 }));
  const schedule = monthlyBreakdown(priced);
  const totals = estimateTotals(priced);
  const showCost = !!costs;
  const top = Math.max(1, ...schedule.map((m) => m.retail));
  return (
    <div className="space-y-5">
      <section className="ui-card p-5">
        <SectionHead
          icon={Layers}
          title="Investment"
          description={`${items.length} product${items.length === 1 ? "" : "s"}, starting ${monthLabel(startMonth, 0, "long")}`}
        />
        <ul className="space-y-2">
          {items.map((it, i) => {
            const p = priced[i];
            const monthly = p.billing_type === "monthly";
            const last = p.start_offset + (monthly ? p.term_months - 1 : 0);
            const later = p.start_offset > 0;
            return (
              <li
                key={it.id}
                className="ui-line flex items-start justify-between gap-3 rounded-xl border border-ink-100 bg-white px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900">
                    {it.product_name}
                    {p.quantity > 1 && <span className="font-normal text-ink-500"> × {p.quantity}</span>}
                  </p>
                  <p className="text-sm text-ink-500">
                    {monthly ? `${price(p.retail_price)}/mo for ${p.term_months} months` : "One time"}
                    {later &&
                      ` · from ${monthLabel(startMonth, p.start_offset)}${last > p.start_offset ? ` to ${monthLabel(startMonth, last)}` : ""}`}
                  </p>
                  {showCost && (
                    <p className="text-xs text-ink-400">
                      Cost {price(p.wholesale_price)}
                      {monthly ? "/mo" : ""}
                    </p>
                  )}
                </div>
                <p className="shrink-0 font-semibold text-ink-900 tabular-nums">{price(lineTotal(p))}</p>
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex items-baseline justify-between gap-3 px-4 text-sm">
          <span className="font-semibold text-ink-900">Contract total</span>
          <span className="font-semibold text-ink-900 tabular-nums">{price(totals.contractTotal)}</span>
        </div>
        {showCost && (
          <div className="mt-1 flex items-baseline justify-between gap-3 px-4 text-sm text-ink-500">
            <span>Cost · margin</span>
            <span className="tabular-nums">
              {price(totals.wholesaleTotal)} · {price(totals.margin)}
            </span>
          </div>
        )}
      </section>

      {schedule.length > 0 && (
        <section className="ui-card p-5">
          <SectionHead
            icon={TrendingUp}
            title="Month by month"
            description={`${schedule.length} month${schedule.length === 1 ? "" : "s"}`}
          />
          <div className="overflow-x-auto pb-1">
            <ol className="flex min-w-max items-end gap-1.5 sm:min-w-0" aria-label="Amount billed each month">
              {schedule.map((m) => (
                <li key={m.index} className="flex min-w-11 flex-1 flex-col items-center gap-1.5">
                  <span className="text-xs font-semibold text-ink-800 tabular-nums">{price(m.retail)}</span>
                  <span
                    className={cn("ui-bar w-full max-w-12 rounded-t-md bg-brand-600", m.retail === 0 && "bg-ink-200")}
                    style={{ height: `${Math.max(4, Math.round((m.retail / top) * 96))}px` }}
                    aria-hidden="true"
                  />
                  <span className="text-xs whitespace-nowrap text-ink-500">
                    {monthLabel(startMonth, m.index).replace(/ 20(\d\d)$/, " $1")}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
    </div>
  );
}
