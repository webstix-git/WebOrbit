import { useEffect, useState } from "react";
import { Percent } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { allBrands, brand as site } from "@/platform/brand/brand";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { Input, Segmented } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api, type Campaign, type Market, type Product } from "../api";
import { canSeeCost } from "../data";
import {
  adjustBy,
  changedRows,
  copyFrom,
  marginPercent,
  priceProblem,
  rowsFor,
  type PriceRowDraft,
} from "../lib/market-prices";
import { groupProducts } from "../lib/products";

/**
 * Every product's price in one market (manage_catalog): offered on/off, price, cost. Copy another market or adjust
 * by a percentage, then save once. Estimates already made keep their prices (copied when the estimate was saved).
 */
export default function PricingPage() {
  const me = useMe();
  const confirm = useConfirm();
  const showCost = canSeeCost(me);
  const q = useQuery(async () => {
    const [products, campaigns, markets, costs] = await Promise.all([
      api.products(),
      api.campaigns(),
      api.markets(),
      showCost ? api.costs() : Promise.resolve(new Map<string, number>()),
    ]);
    return { products, campaigns, markets, costs };
  }, []);
  // A Super Admin starts on the company of the site they are on; everyone else on their own.
  const [brand, setBrand] = useState(me.is_super_admin ? site.id : me.brand_id);
  const [market, setMarket] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [version, setVersion] = useState(0);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { products, campaigns, markets, costs } = q.data;
  const brands = allBrands.filter((b) => campaigns.some((c) => c.brand_id === b.id));
  const brandMarkets = markets.filter((m) => m.brand_id === brand && m.is_active);
  const current = brandMarkets.length ? (brandMarkets.find((m) => m.id === market) ?? brandMarkets[0]).id : null;

  /** Ask before throwing away unsaved prices. */
  const leave = async () =>
    !dirty ||
    (await confirm({
      title: "Discard price changes?",
      message: "Your changes have not been saved.",
      confirmLabel: "Discard",
    }));

  return (
    <div>
      <PageHeader
        title="Pricing"
        description="Set what each market offers and charges. Estimates already made keep their prices."
        actions={
          me.is_super_admin &&
          brands.length > 1 && (
            <Segmented
              value={brand}
              onChange={(v) =>
                void leave().then((ok) => {
                  if (!ok) return;
                  setDirty(false);
                  setBrand(v);
                  setMarket(null);
                })
              }
              options={brands.map((b) => ({ value: b.id, label: b.name }))}
            />
          )
        }
      />
      <MarketPrices
        key={`${brand}|${current}|${version}`}
        market={current}
        markets={brandMarkets}
        campaigns={campaigns.filter((c) => c.brand_id === brand)}
        products={products.filter((p) => p.brand_id === brand && !p.deleted_at)}
        costs={costs}
        showCost={showCost}
        onDirty={setDirty}
        onMarket={(id) =>
          void leave().then((ok) => {
            if (!ok) return;
            setDirty(false);
            setMarket(id);
          })
        }
        onSaved={async () => {
          setDirty(false);
          await q.reload();
          setVersion((v) => v + 1); // start again from the saved prices
        }}
      />
    </div>
  );
}

function MarketPrices({
  market,
  markets,
  campaigns,
  products,
  costs,
  showCost,
  onDirty,
  onMarket,
  onSaved,
}: {
  market: string | null;
  markets: Market[];
  campaigns: Campaign[];
  products: Product[];
  costs: Map<string, number>;
  showCost: boolean;
  onDirty: (dirty: boolean) => void;
  onMarket: (id: string) => void;
  onSaved: () => Promise<void>;
}) {
  const toast = useToast();
  const [saved] = useState(() => rowsFor(products, market, costs));
  const [rows, setRowsState] = useState<PriceRowDraft[]>(saved);
  const [percent, setPercent] = useState("");
  const [alsoCost, setAlsoCost] = useState(false);
  const [busy, setBusy] = useState(false);
  const changed = changedRows(rows, saved);
  const dirty = changed.length > 0;
  const setRows = (next: PriceRowDraft[]) => {
    setRowsState(next);
    onDirty(changedRows(next, saved).length > 0);
  };
  const nameOf = (id: string) => products.find((p) => p.id === id)?.name ?? "a product";
  const marketName = markets.find((m) => m.id === market)?.name;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function save() {
    const problem = priceProblem(rows, nameOf);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      await api.saveMarketPrices(
        changed
          .filter((r) => r.retail !== "" || r.offered)
          .map((r) => ({
            product_id: r.product_id,
            market_id: market,
            is_enabled: r.offered,
            retail: Number(r.retail) || 0,
            ...(showCost && r.wholesale !== "" ? { wholesale: Number(r.wholesale) } : {}),
          })),
      );
      await onSaved();
      toast.success(`Prices saved${marketName ? ` for ${marketName}` : ""}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  function applyPercent() {
    const p = Number(percent);
    if (!percent.trim() || !Number.isFinite(p) || p <= -100) return toast.error("Enter a percentage, e.g. 5 or -10.");
    setRows(adjustBy(rows, p, alsoCost && showCost));
    toast.success(`Offered prices ${p >= 0 ? "raised" : "lowered"} by ${Math.abs(p)}%. Save to keep it.`);
  }

  const patch = (id: string, c: Partial<PriceRowDraft>) =>
    setRows(rows.map((r) => (r.product_id === id ? { ...r, ...c } : r)));
  const others = markets.filter((m) => m.id !== market);
  const th = "px-4 py-2.5 text-left text-xs font-medium text-ink-500";

  return (
    <div className="space-y-5">
      {/* Above the product cards, so the market lists open over them. */}
      <Card className="relative z-10 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-4">
          {markets.length > 0 ? (
            <FormField label="Market" htmlFor="pricing-market" className="w-full sm:w-64">
              <Combobox
                id="pricing-market"
                clearable={false}
                value={market ?? ""}
                onChange={(v) => v && v !== market && onMarket(v)}
                options={markets.map((m) => ({ value: m.id, label: m.name }))}
              />
            </FormField>
          ) : (
            <p className="text-sm text-ink-600">One price list: this company has no markets.</p>
          )}
          {others.length > 0 && (
            <FormField label="Copy from market" htmlFor="pricing-copy" className="w-full sm:w-64">
              <Combobox
                id="pricing-copy"
                value=""
                placeholder="Choose a market"
                onChange={(v) => {
                  if (!v) return;
                  setRows(copyFrom(rows, products, v, costs));
                  toast.success(`Copied ${others.find((m) => m.id === v)?.name}. Save to keep it.`);
                }}
                options={others.map((m) => ({ value: m.id, label: m.name }))}
              />
            </FormField>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <FormField label="Adjust offered prices" htmlFor="pricing-pct" className="w-32">
              <Input
                id="pricing-pct"
                type="number"
                placeholder="%"
                value={percent}
                onChange={(e) => setPercent(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && applyPercent()}
              />
            </FormField>
            <Button variant="outline" onClick={applyPercent}>
              <Percent />
              Apply
            </Button>
            {showCost && <Switch checked={alsoCost} onChange={setAlsoCost} label="Costs too" className="mb-2 ml-1" />}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {dirty && <Badge tone="amber">{changed.length} changed</Badge>}
            <Button variant="ghost" disabled={!dirty || busy} onClick={() => setRows(saved)}>
              Undo
            </Button>
            <Button disabled={!dirty || busy} onClick={() => void save()}>
              Save prices
            </Button>
          </div>
        </div>
      </Card>

      {!products.length && (
        <Card className="p-5 text-sm text-ink-600">No products yet. Add them in Campaigns &amp; products.</Card>
      )}
      {campaigns.map((c) => {
        const list = products.filter((p) => p.campaign_id === c.id);
        if (!list.length) return null;
        return (
          <Card key={c.id}>
            <div className="border-b border-ink-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-ink-900">{c.name}</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead className="border-b border-ink-100">
                  <tr>
                    <th className={th}>Product</th>
                    <th className={th}>Offered</th>
                    <th className={`${th} text-right`}>Price</th>
                    {showCost && <th className={`${th} text-right`}>Cost</th>}
                    {showCost && <th className={`${th} text-right`}>Margin</th>}
                  </tr>
                </thead>
                {groupProducts(list).map((g) => (
                  <tbody key={g.key} className="divide-y divide-ink-100 border-b border-ink-100 last:border-b-0">
                    {g.subcategory && (
                      <tr>
                        <td
                          colSpan={showCost ? 5 : 3}
                          className="bg-ink-50/60 px-4 py-1.5 text-xs font-semibold text-ink-600"
                        >
                          {g.subcategory} · packages
                        </td>
                      </tr>
                    )}
                    {g.items.map((p) => {
                      const r = rows.find((x) => x.product_id === p.id)!;
                      const isChanged = changed.some((x) => x.product_id === p.id);
                      const margin = marginPercent(r);
                      return (
                        <tr
                          key={p.id}
                          className={cn("text-sm", isChanged && "bg-amber-50/60", !r.offered && "text-ink-500")}
                        >
                          <td className="px-4 py-2">
                            <span className={cn("font-medium", r.offered ? "text-ink-900" : "text-ink-500")}>
                              {p.name}
                            </span>
                            <span className="block text-xs text-ink-500">
                              {p.billing_type === "monthly" ? "Monthly" : "One-time"}
                              {!p.is_active && " · hidden from reps"}
                            </span>
                          </td>
                          <td className="px-4 py-2">
                            <Switch
                              checked={r.offered}
                              onChange={(v) => patch(p.id, { offered: v })}
                              aria-label={`Offer ${p.name}${marketName ? ` in ${marketName}` : ""}`}
                            />
                          </td>
                          <td className="px-4 py-2">
                            <Input
                              aria-label={`Price of ${p.name}`}
                              type="number"
                              min={0}
                              step="0.01"
                              className="ml-auto w-28 text-right"
                              value={r.retail}
                              onChange={(e) => patch(p.id, { retail: e.target.value })}
                            />
                          </td>
                          {showCost && (
                            <td className="px-4 py-2">
                              <Input
                                aria-label={`Cost of ${p.name}`}
                                type="number"
                                min={0}
                                step="0.01"
                                className="ml-auto w-28 text-right"
                                value={r.wholesale}
                                onChange={(e) => patch(p.id, { wholesale: e.target.value })}
                              />
                            </td>
                          )}
                          {showCost && (
                            <td
                              className={cn(
                                "px-4 py-2 text-right tabular-nums",
                                margin !== null && margin < 0 ? "text-red-700" : "text-ink-600",
                              )}
                            >
                              {margin === null ? "—" : `${margin}%`}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                ))}
              </table>
            </div>
          </Card>
        );
      })}
      <p className="px-1 text-xs text-ink-500">Prices are in US dollars, per month for monthly products.</p>
    </div>
  );
}
