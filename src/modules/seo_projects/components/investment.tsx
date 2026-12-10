import { Card, CardHeader } from "@/components/ui/card";
import type { Item } from "../api";
import { estimateTotals, lineTotal, money, monthLabel, monthlyBreakdown, toPriced } from "../lib/pricing";

/** Investment lines and the month-by-month schedule of an estimate (estimate and order pages). */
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
  const th = "px-4 py-2.5 text-left text-xs font-medium text-ink-500";
  const td = "px-4 py-2.5 text-sm text-ink-800";
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Investment" description={`Starts ${monthLabel(startMonth, 0, "long")}`} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px]">
            <thead className="border-b border-ink-100">
              <tr>
                <th className={th}>Product</th>
                <th className={th}>Billing</th>
                <th className={th}>Runs</th>
                <th className={`${th} text-right`}>Rate</th>
                {showCost && <th className={`${th} text-right`}>Cost</th>}
                <th className={`${th} text-right`}>Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-100">
              {items.map((it, i) => {
                const p = priced[i];
                const last = p.start_offset + (p.billing_type === "one_time" ? 0 : p.term_months - 1);
                return (
                  <tr key={it.id}>
                    <td className={`${td} font-medium text-ink-900`}>{it.product_name}</td>
                    <td className={td}>{p.billing_type === "monthly" ? `${p.term_months} months` : "One-time"}</td>
                    <td className={td}>
                      {monthLabel(startMonth, p.start_offset)}
                      {last > p.start_offset ? ` – ${monthLabel(startMonth, last)}` : ""}
                    </td>
                    <td className={`${td} text-right tabular-nums`}>
                      {money(p.retail_price)}
                      {p.billing_type === "monthly" ? "/mo" : ""}
                    </td>
                    {showCost && (
                      <td className={`${td} text-right text-ink-500 tabular-nums`}>{money(p.wholesale_price)}</td>
                    )}
                    <td className={`${td} text-right font-semibold tabular-nums`}>{money(lineTotal(p))}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t border-ink-200">
              <tr>
                <td className={`${td} font-semibold`} colSpan={showCost ? 5 : 4}>
                  Contract total
                </td>
                <td className={`${td} text-right font-semibold tabular-nums`}>{money(totals.contractTotal)}</td>
              </tr>
              {showCost && (
                <tr>
                  <td className={`${td} text-ink-500`} colSpan={5}>
                    Cost · margin
                  </td>
                  <td className={`${td} text-right text-ink-500 tabular-nums`}>
                    {money(totals.wholesaleTotal)} · {money(totals.margin)}
                  </td>
                </tr>
              )}
            </tfoot>
          </table>
        </div>
      </Card>
      {schedule.length > 0 && (
        <Card>
          <CardHeader title="Monthly schedule" description={`${schedule.length} months`} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[360px]">
              <thead className="border-b border-ink-100">
                <tr>
                  <th className={th}>Month</th>
                  <th className={`${th} text-right`}>Amount</th>
                  {showCost && <th className={`${th} text-right`}>Cost</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {schedule.map((m) => (
                  <tr key={m.index}>
                    <td className={td}>{monthLabel(startMonth, m.index, "long")}</td>
                    <td className={`${td} text-right tabular-nums`}>{money(m.retail)}</td>
                    {showCost && <td className={`${td} text-right text-ink-500 tabular-nums`}>{money(m.wholesale)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
