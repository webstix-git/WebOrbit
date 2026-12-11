import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, ListChecks } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { allBrands, brand as site } from "@/platform/brand/brand";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Combobox } from "@/components/ui/combobox";
import { Dialog } from "@/components/ui/dialog";
import { Input, Segmented, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { RadioGroup } from "@/components/ui/radio-group";
import { Stepper } from "@/components/ui/stepper";
import { SummaryPanel } from "@/components/ui/summary-panel";
import { useToast } from "@/components/ui/toast";
import { api, type Estimate, type Product } from "../api";
import type { Me } from "@/platform/types";
import { canSeeCost, loadLookups, marketsFor, regenerateSlides, type Lookups } from "../data";
import {
  estimateTotals,
  firstOfMonth,
  lineTotal,
  money,
  monthLabel,
  monthlyBreakdown,
  type PricedItem,
} from "../lib/pricing";
import { bareDomain, clientDomain } from "../lib/domain";
import { groupProducts, togglePick, type PickedItem } from "../lib/products";

type ClientMode = "client" | "prospect" | "none";
type Step = "market" | "client" | "campaign" | "products" | "investment";
const STEP_LABEL: Record<Step, string> = {
  market: "Market",
  client: "Client",
  campaign: "Campaign",
  products: "Products",
  investment: "Investment",
};

interface Draft {
  brand_id: string;
  market_id: string;
  mode: ClientMode;
  organization_id: string;
  name: string;
  prospect: string;
  website: string;
  /** The client's website, printed on the proposal. Filled when a client is picked. */
  domain: string;
  campaign_id: string;
  start_month: string;
  notes: string;
  picked: PickedItem[];
}

/** New estimate (/new) and edit (/:id/edit): Market → Client → Campaign → Products → Investment. */
export default function EstimateForm() {
  const { id } = useParams();
  const me = useMe();
  const showCost = canSeeCost(me);
  const q = useQuery(async () => {
    const [lookups, products, costs, existing] = await Promise.all([
      loadLookups(),
      api.products(),
      showCost ? api.costs() : Promise.resolve(new Map<string, number>()),
      id ? api.estimate(id) : Promise.resolve(null),
    ]);
    return { lookups, products, costs, existing };
  }, [id]);
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  if (q.data.existing?.status === "approved") return <ErrorNote error="An approved estimate cannot be changed." />;
  return <Wizard key={id ?? "new"} id={id} data={q.data} />;
}

type Loaded = { lookups: Lookups; products: Product[]; costs: Map<string, number>; existing: Estimate | null };

/** The draft a new estimate starts from (my brand and, if only one, my market), or the estimate being edited. */
function startDraft(me: Me, { lookups, existing }: Loaded): Draft {
  if (existing)
    return {
      brand_id: existing.brand_id,
      market_id: existing.market_id ?? "",
      mode: existing.organization_id ? "client" : "none",
      organization_id: existing.organization_id ?? "",
      name: existing.name,
      prospect: "",
      website: "",
      domain: existing.domain ?? "",
      campaign_id: existing.campaign_id,
      start_month: existing.start_month,
      notes: existing.notes ?? "",
      picked: existing.seo_estimate_items
        .filter((i) => i.product_id)
        .map((i) => ({ product_id: i.product_id!, term_months: i.term_months, start_offset: i.start_offset })),
    };
  // A Super Admin starts on the company of the site they are on; everyone else on their own.
  const brandId = me.is_super_admin ? site.id : me.brand_id;
  const mine = marketsFor(me, lookups.markets, brandId);
  const campaigns = lookups.campaigns.filter((c) => c.brand_id === brandId && c.is_active);
  return {
    brand_id: brandId,
    market_id: mine.length === 1 ? mine[0].id : "",
    mode: "client",
    organization_id: "",
    name: "",
    prospect: "",
    website: "",
    domain: "",
    campaign_id: campaigns.length === 1 ? campaigns[0].id : "",
    start_month: firstOfMonth(new Date(Date.now() + 15 * 86400000)),
    notes: "",
    picked: [],
  };
}

function Wizard({ id, data }: { id: string | undefined; data: Loaded }) {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const showCost = canSeeCost(me);
  const [draft, setDraft] = useState<Draft>(() => startDraft(me, data));
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [compare, setCompare] = useState<Product[] | null>(null);
  const [domains, setDomains] = useState<{ org: string; names: string[] } | null>(null);
  const orgsQ = useQuery(() => api.orgs(draft.brand_id), [draft.brand_id]);
  const lookups = data.lookups;
  const brandMarkets = marketsFor(me, lookups.markets, draft.brand_id);
  const hasMarkets = lookups.markets.some((m) => m.brand_id === draft.brand_id && m.is_active);
  const steps: Step[] = [
    ...((me.is_super_admin && !id) || (hasMarkets && brandMarkets.length !== 1) ? (["market"] as const) : []),
    "client",
    "campaign",
    "products",
    "investment",
  ];
  const current = steps[Math.min(step, steps.length - 1)];

  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const marketId = hasMarkets ? draft.market_id || null : null;
  const campaigns = lookups.campaigns.filter((c) => c.brand_id === draft.brand_id && c.is_active);
  const priceOf = (p: Product) => p.seo_product_prices.find((x) => x.market_id === marketId && x.is_enabled);
  const offered = data.products.filter(
    (p) => p.campaign_id === draft.campaign_id && !p.deleted_at && p.is_active && priceOf(p),
  );
  const orgs = (orgsQ.data ?? []).filter((o) => !marketId || !o.market_id || o.market_id === marketId);
  const items: (PricedItem & { product: Product })[] = draft.picked.flatMap((pk) => {
    const product = offered.find((p) => p.id === pk.product_id);
    const price = product && priceOf(product);
    if (!product || !price) return [];
    return [
      {
        product,
        billing_type: product.billing_type,
        quantity: 1,
        term_months: product.billing_type === "one_time" ? 1 : pk.term_months,
        start_offset: pk.start_offset,
        retail_price: price.retail,
        wholesale_price: data.costs.get(price.id) ?? 0,
      },
    ];
  });
  const totals = estimateTotals(items);
  const schedule = monthlyBreakdown(items);

  function problem(s: Step): string | null {
    if (s === "market" && hasMarkets && !draft.market_id) return "Choose a market.";
    if (s === "client") {
      if (draft.mode === "client" && !draft.organization_id) return "Choose a client, or pick another option.";
      if (draft.mode === "prospect" && !draft.prospect.trim()) return "Give the prospect a name.";
      if (draft.mode === "none" && !draft.name.trim()) return "Give the estimate a name.";
    }
    if (s === "campaign" && !draft.campaign_id) return "Choose a campaign.";
    if (s === "products" && !items.length) return "Choose at least one product.";
    return null;
  }

  async function next() {
    const err = problem(current);
    if (err) return toast.error(err);
    if (current === "client" && draft.mode === "prospect") {
      setBusy(true);
      try {
        const orgId = await api.addProspect(draft.brand_id, marketId, draft.prospect.trim(), draft.website.trim());
        await orgsQ.reload();
        setDraft({
          ...draft,
          mode: "client",
          organization_id: orgId,
          prospect: "",
          website: "",
          domain: bareDomain(draft.website),
        });
        setDomains({ org: orgId, names: [] });
        toast.success("Prospect added to Clients.");
      } catch (e) {
        setBusy(false);
        return toast.error(e instanceof Error ? e.message : String(e));
      }
      setBusy(false);
    }
    setStep(steps.indexOf(current) + 1);
  }

  async function finish() {
    for (const s of steps) {
      const err = problem(s);
      if (err) {
        setStep(steps.indexOf(s));
        return toast.error(err);
      }
    }
    setBusy(true);
    try {
      const saved = await api.saveEstimate({
        id,
        brand_id: draft.brand_id,
        market_id: marketId,
        organization_id: draft.mode === "client" ? draft.organization_id : null,
        name: draft.mode === "none" ? draft.name.trim() : "",
        domain: draft.mode === "client" ? draft.domain : "",
        campaign_id: draft.campaign_id,
        start_month: draft.start_month,
        notes: draft.notes,
        items: items.map((i) => ({
          product_id: i.product.id,
          term_months: i.term_months,
          start_offset: i.start_offset,
        })),
      });
      await regenerateSlides(saved, me.display_name);
      toast.success(
        id ? "Estimate saved. The proposal was rebuilt from it." : "Estimate created. Now shape the proposal.",
      );
      navigate(`/admin/seo_projects/${saved}/proposal`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  /** Picking a client fills Domain from the client's domains (Domains app), else its website, else leaves it empty. */
  async function pickClient(orgId: string) {
    setDraft((d) => ({ ...d, organization_id: orgId, domain: "" }));
    setDomains(null);
    if (!orgId) return;
    let names: string[] = [];
    try {
      names = await api.clientDomains(orgId);
    } catch {
      // No access to the client's domains: fall back to the website.
    }
    const website = orgsQ.data?.find((o) => o.id === orgId)?.website;
    setDraft((d) => (d.organization_id === orgId ? { ...d, domain: clientDomain(names, website) } : d));
    setDomains({ org: orgId, names });
  }
  const otherDomains = domains?.org === draft.organization_id ? domains.names.filter((n) => n !== draft.domain) : [];

  const rate = (p: Product) => {
    const price = priceOf(p);
    return price ? `${money(price.retail)}${p.billing_type === "monthly" ? "/mo" : " one-time"}` : "";
  };
  const isLast = steps.indexOf(current) === steps.length - 1;

  return (
    <div>
      <RecordHeader
        backTo={id ? `/admin/seo_projects/${id}` : "/admin/seo_projects"}
        backLabel={id ? "Estimate" : "Estimates"}
        title={id ? `Edit ${data.existing?.code ?? "estimate"}` : "New estimate"}
        subtitle={id ? "Saving rebuilds the proposal slides from the templates." : undefined}
        mode="create"
        busy={busy}
        saveLabel={id ? "Save estimate" : "Create estimate"}
        onCancel={() => navigate(id ? `/admin/seo_projects/${id}` : "/admin/seo_projects")}
        onSave={() => void finish()}
      />
      <Card className="mb-5 p-4">
        <Stepper steps={steps.map((s) => STEP_LABEL[s])} current={steps.indexOf(current)} onStep={(i) => setStep(i)} />
      </Card>
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_360px]">
        <Card className="p-5 sm:p-6">
          {current === "market" && (
            <div className="space-y-5">
              <h2 className="text-lg font-semibold text-ink-900">Which market is this estimate for?</h2>
              {me.is_super_admin && !id && (
                <FormField label="Company">
                  <Segmented
                    value={draft.brand_id}
                    onChange={(v) =>
                      set({ brand_id: v, market_id: "", organization_id: "", campaign_id: "", picked: [] })
                    }
                    options={allBrands.map((b) => ({ value: b.id, label: b.name }))}
                  />
                </FormField>
              )}
              {hasMarkets ? (
                <FormField label="Market" htmlFor="seo-market" hint="Products and prices follow the market.">
                  <Combobox
                    id="seo-market"
                    value={draft.market_id}
                    onChange={(v) => set({ market_id: v, organization_id: "", picked: [] })}
                    options={brandMarkets.map((m) => ({ value: m.id, label: m.name }))}
                    placeholder="Choose a market"
                  />
                </FormField>
              ) : (
                <p className="text-sm text-ink-600">This company has no markets: one price list applies.</p>
              )}
            </div>
          )}

          {current === "client" && (
            <div className="space-y-5">
              <h2 className="text-lg font-semibold text-ink-900">Who is it for?</h2>
              <RadioGroup
                name="seo-client-mode"
                value={draft.mode}
                onChange={(v) => set({ mode: v })}
                options={[
                  { value: "client", label: "Existing client" },
                  { value: "prospect", label: "New prospect" },
                  { value: "none", label: "No client yet" },
                ]}
              />
              {draft.mode === "client" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    label="Client"
                    htmlFor="seo-client"
                    hint={marketId ? "Clients in this market." : undefined}
                  >
                    <Combobox
                      id="seo-client"
                      value={draft.organization_id}
                      onChange={(v) => void pickClient(v)}
                      options={orgs.map((o) => ({
                        value: o.id,
                        label: o.name,
                        hint: o.status === "prospect" ? "Prospect" : (o.website ?? undefined),
                      }))}
                      placeholder={orgsQ.loading ? "Loading clients…" : "Search clients"}
                    />
                  </FormField>
                  {draft.organization_id && (
                    <FormField
                      label="Domain"
                      htmlFor="seo-domain"
                      hint={
                        otherDomains.length ? (
                          <span className="flex flex-wrap items-center gap-x-2">
                            Also:
                            {otherDomains.map((n) => (
                              <button
                                key={n}
                                type="button"
                                className="text-brand-700 underline-offset-2 hover:underline"
                                onClick={() => set({ domain: n })}
                              >
                                {n}
                              </button>
                            ))}
                          </span>
                        ) : (
                          "Printed on the proposal."
                        )
                      }
                    >
                      <Input
                        id="seo-domain"
                        value={draft.domain}
                        placeholder="example.com"
                        onChange={(e) => set({ domain: e.target.value })}
                        onBlur={() => set({ domain: bareDomain(draft.domain) })}
                      />
                    </FormField>
                  )}
                </div>
              )}
              {draft.mode === "prospect" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Business name" htmlFor="seo-prospect">
                    <Input
                      id="seo-prospect"
                      value={draft.prospect}
                      onChange={(e) => set({ prospect: e.target.value })}
                    />
                  </FormField>
                  <FormField label="Website (optional)" htmlFor="seo-website">
                    <Input
                      id="seo-website"
                      value={draft.website}
                      placeholder="https://"
                      onChange={(e) => set({ website: e.target.value })}
                    />
                  </FormField>
                  <p className="text-xs text-ink-500 sm:col-span-2">
                    Added to Clients as a prospect{marketId ? " in this market" : ""} when you continue.
                  </p>
                </div>
              )}
              {draft.mode === "none" && (
                <FormField label="Estimate name" htmlFor="seo-name" hint="You can attach a client later by editing.">
                  <Input id="seo-name" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
                </FormField>
              )}
            </div>
          )}

          {current === "campaign" && (
            <div className="space-y-5">
              <h2 className="text-lg font-semibold text-ink-900">Choose a campaign</h2>
              {campaigns.length ? (
                <ChoiceCards
                  name="Campaign"
                  value={[draft.campaign_id]}
                  onToggle={(v) => set({ campaign_id: v, picked: v === draft.campaign_id ? draft.picked : [] })}
                  options={campaigns.map((c) => ({ value: c.id, title: c.name, description: c.description }))}
                />
              ) : (
                <p className="text-sm text-ink-600">No active campaigns yet. Ask an administrator to add one.</p>
              )}
            </div>
          )}

          {current === "products" && (
            <div className="space-y-6">
              <h2 className="text-lg font-semibold text-ink-900">Choose products</h2>
              {!offered.length && <p className="text-sm text-ink-600">No products are offered in this market yet.</p>}
              {groupProducts(offered).map((g) => (
                <section key={g.key} className="space-y-2">
                  {g.subcategory && (
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-ink-800">
                        {g.subcategory} <span className="font-normal text-ink-500">· choose one package</span>
                      </h3>
                      <Button variant="ghost" size="sm" onClick={() => setCompare(g.items)}>
                        <ListChecks />
                        See features
                      </Button>
                    </div>
                  )}
                  <ChoiceCards
                    name={g.subcategory ?? g.items[0].name}
                    multiple
                    columns={g.items.length > 2 ? 3 : 2}
                    value={draft.picked.map((p) => p.product_id)}
                    onToggle={(v) => set({ picked: togglePick(offered, draft.picked, v) })}
                    options={g.items.map((p) => ({
                      value: p.id,
                      title: p.name,
                      description: p.description,
                      aside: rate(p),
                    }))}
                  />
                </section>
              ))}
            </div>
          )}

          {current === "investment" && (
            <div className="space-y-5">
              <h2 className="text-lg font-semibold text-ink-900">Investment</h2>
              <FormField label="Start month" htmlFor="seo-start" className="max-w-xs">
                <Input
                  id="seo-start"
                  type="month"
                  value={draft.start_month.slice(0, 7)}
                  onChange={(e) => e.target.value && set({ start_month: `${e.target.value}-01` })}
                />
              </FormField>
              <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200">
                {items.map((it) => {
                  const pk = draft.picked.find((p) => p.product_id === it.product.id)!;
                  const patch = (c: Partial<PickedItem>) =>
                    set({ picked: draft.picked.map((p) => (p.product_id === pk.product_id ? { ...p, ...c } : p)) });
                  return (
                    <li key={it.product.id} className="flex flex-wrap items-end gap-x-5 gap-y-3 p-4">
                      <div className="min-w-48 flex-1">
                        <p className="font-medium text-ink-900">{it.product.name}</p>
                        <p className="text-sm text-ink-600">{rate(it.product)}</p>
                      </div>
                      {it.billing_type === "monthly" && (
                        <FormField label="Months" htmlFor={`term-${pk.product_id}`} className="w-24">
                          <Input
                            id={`term-${pk.product_id}`}
                            type="number"
                            min={1}
                            max={60}
                            value={pk.term_months}
                            onChange={(e) =>
                              patch({ term_months: Math.min(60, Math.max(1, Number(e.target.value) || 1)) })
                            }
                          />
                        </FormField>
                      )}
                      <FormField label="Starts" className="w-40">
                        <Combobox
                          aria-label={`${it.product.name} starts`}
                          clearable={false}
                          value={String(pk.start_offset)}
                          onChange={(v) => patch({ start_offset: Number(v) || 0 })}
                          options={Array.from({ length: 12 }, (_, i) => ({
                            value: String(i),
                            label: monthLabel(draft.start_month, i),
                            hint: i ? `Month ${i + 1}` : "First month",
                          }))}
                        />
                      </FormField>
                      <p className="ml-auto w-28 pb-2.5 text-right text-sm font-semibold tabular-nums text-ink-900">
                        {money(lineTotal(it))}
                      </p>
                    </li>
                  );
                })}
              </ul>
              <FormField label="Notes (staff only)" htmlFor="seo-notes">
                <Textarea
                  id="seo-notes"
                  value={draft.notes}
                  onChange={(e) => set({ notes: e.target.value })}
                  className="min-h-20"
                />
              </FormField>
            </div>
          )}

          <div className="mt-8 flex items-center justify-between gap-3 border-t border-ink-100 pt-5">
            <Button
              variant="outline"
              disabled={steps.indexOf(current) === 0 || busy}
              onClick={() => setStep(steps.indexOf(current) - 1)}
            >
              <ChevronLeft />
              Back
            </Button>
            {isLast ? (
              <Button disabled={busy} onClick={() => void finish()}>
                {id ? "Save estimate" : "Create estimate"}
              </Button>
            ) : (
              <Button disabled={busy} onClick={() => void next()}>
                Next
                <ChevronRight />
              </Button>
            )}
          </div>
        </Card>

        <SummaryPanel
          className="xl:sticky xl:top-20"
          title="Estimate summary"
          lines={[
            ...items.map((i) => ({
              label: i.product.name,
              value: `${money(i.retail_price)}${i.billing_type === "monthly" ? "/mo" : ""}`,
            })),
            ...(totals.oneTime ? [{ label: "One-time", value: money(totals.oneTime), muted: true }] : []),
            ...(schedule.length
              ? [
                  {
                    label: "Contract",
                    value: `${schedule.length} months · ${money(totals.contractTotal)}`,
                    muted: true,
                  },
                ]
              : []),
            ...(showCost && items.length
              ? [
                  { label: "Cost", value: money(totals.wholesaleTotal), muted: true },
                  { label: "Margin", value: money(totals.margin), muted: true },
                ]
              : []),
          ]}
          totalLabel="Per month"
          total={money(totals.monthly)}
          extra={items.length ? undefined : "Pick products to see the investment."}
        />
      </div>

      {compare && (
        <Dialog title="Compare packages" onClose={() => setCompare(null)}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {compare.map((p) => {
              const on = draft.picked.some((x) => x.product_id === p.id);
              return (
                <div
                  key={p.id}
                  className={`rounded-xl border p-4 ${on ? "border-brand-500 bg-brand-50" : "border-ink-200"}`}
                >
                  <p className="font-semibold text-ink-900">{p.name}</p>
                  <p className="text-sm text-ink-700">{rate(p)}</p>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-700">
                    {p.seo_product_features.map((f) => (
                      <li key={f.id}>{f.label}</li>
                    ))}
                  </ul>
                  <Button
                    className="mt-4 w-full"
                    variant={on ? "outline" : "primary"}
                    onClick={() => set({ picked: togglePick(offered, draft.picked, p.id) })}
                  >
                    {on ? "Remove" : "Choose this package"}
                  </Button>
                </div>
              );
            })}
          </div>
        </Dialog>
      )}
    </div>
  );
}
