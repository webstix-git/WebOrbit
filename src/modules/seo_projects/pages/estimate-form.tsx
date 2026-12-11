import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, CircleAlert, Columns3, List, TriangleAlert } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { allBrands, brand as site } from "@/platform/brand/brand";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Combobox } from "@/components/ui/combobox";
import { Input, Segmented, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
import { Avatar } from "@/components/ui/avatar";
import { Stepper } from "@/components/ui/stepper";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { api, type Estimate, type Org, type Product } from "../api";
import type { Me } from "@/platform/types";
import { canSeeCost, loadLookups, marketName, marketsFor, regenerateSlides, type Lookups } from "../data";
import {
  estimateTotals,
  firstOfMonth,
  lineTotal,
  monthLabel,
  monthlyBreakdown,
  price as amount,
  type PricedItem,
} from "../lib/pricing";
import { bareDomain, clientDomain } from "../lib/domain";
import { EstimateSummary } from "../components/estimate-summary";
import { findDuplicates, nameTokens, splitFeatures } from "../lib/flow";
import { groupProducts, togglePick, type PickedItem } from "../lib/products";
import {
  clearSavedDraft,
  readPackageView,
  readSavedDraft,
  writePackageView,
  writeSavedDraft,
  type PackageView,
} from "../lib/saved-draft";

type ClientMode = "client" | "prospect" | "none";
type Step = "client" | "products" | "terms";
const STEPS: Step[] = ["client", "products", "terms"];
const STEP_LABEL: Record<Step, string> = { client: "Client", products: "Products", terms: "Terms" };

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
  /** "name|website" the rep said is not one of the similar existing clients. */
  notDuplicate: string;
}

/** New estimate (/new) and edit (/:id/edit): Client → Products → Terms. */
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

/** The draft a new estimate starts from (an unfinished one on this device, else my brand and market). */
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
      notDuplicate: "",
    };
  const saved = readSavedDraft<Draft>(me.id);
  if (saved) return saved.draft;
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
    notDuplicate: "",
  };
}

function Wizard({ id, data }: { id: string | undefined; data: Loaded }) {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const showCost = canSeeCost(me);
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState<Draft>(() => startDraft(me, data));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<PackageView>(readPackageView);
  const [domains, setDomains] = useState<{ org: string; names: string[] } | null>(null);
  const orgsQ = useQuery(() => api.orgs(draft.brand_id), [draft.brand_id]);
  const lookups = data.lookups;
  const existing = data.existing;
  const brandMarkets = marketsFor(me, lookups.markets, draft.brand_id);
  const hasMarkets = lookups.markets.some((m) => m.brand_id === draft.brand_id && m.is_active);
  const chooseCompany = me.is_super_admin && !id;
  const chooseMarket = hasMarkets && brandMarkets.length !== 1;

  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };
  const marketId = hasMarkets ? draft.market_id || null : null;
  const campaigns = lookups.campaigns.filter((c) => c.brand_id === draft.brand_id && c.is_active);
  const priceOf = (p: Product) => p.seo_product_prices.find((x) => x.market_id === marketId && x.is_enabled);
  const offered = data.products.filter(
    (p) => p.campaign_id === draft.campaign_id && !p.deleted_at && p.is_active && priceOf(p),
  );
  const allOrgs = orgsQ.data ?? [];
  const orgs = allOrgs.filter((o) => !marketId || !o.market_id || o.market_id === marketId);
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

  // Possible duplicates of a new prospect (all of my company's clients I can see, any market).
  const dupKey = `${nameTokens(draft.prospect).join(" ")}|${bareDomain(draft.website)}`;
  const dups =
    draft.mode === "prospect" && draft.prospect.trim().length >= 3 && draft.notDuplicate !== dupKey
      ? findDuplicates(draft.prospect, draft.website, allOrgs)
      : [];
  const usable = (o: Org) => !marketId || !o.market_id || o.market_id === marketId;

  function problem(s: Step): string | null {
    if (s === "client") {
      if (hasMarkets && !draft.market_id) return "Choose a market.";
      if (draft.mode === "client" && !draft.organization_id) return "Choose a client, or pick another option.";
      if (draft.mode === "prospect" && !draft.prospect.trim()) return "Give the prospect a name.";
      if (draft.mode === "prospect" && dups.length)
        return "Check the similar clients first: use one, or say it is a different business.";
      if (draft.mode === "none" && !draft.name.trim()) return "Give the estimate a name.";
    }
    if (s === "products") {
      if (!draft.campaign_id) return "Choose a campaign.";
      if (!items.length) return "Choose at least one product.";
    }
    return null;
  }

  // The step lives in the URL (?step=2) so Back in the browser moves between steps; a link to a later step
  // than the draft allows lands on the first step that still needs something.
  const asked = Math.max(0, Math.min(STEPS.length - 1, Number(params.get("step") ?? "1") - 1 || 0));
  const firstOpen = STEPS.findIndex((s) => problem(s));
  const stepIndex = firstOpen === -1 ? asked : Math.min(asked, firstOpen);
  const current = STEPS[stepIndex];
  const goStep = (i: number) =>
    setParams((p) => {
      p.set("step", String(i + 1));
      return p;
    });

  // Keep an unfinished new estimate on this device (Estimates list offers Resume / Discard).
  useEffect(() => {
    if (id || !dirty) return;
    const label =
      draft.mode === "prospect"
        ? draft.prospect
        : draft.mode === "none"
          ? draft.name
          : (orgsQ.data?.find((o) => o.id === draft.organization_id)?.name ?? "");
    writeSavedDraft(me.id, { draft, step: stepIndex, label, savedAt: new Date().toISOString() });
  }, [draft, dirty, id, me.id, stepIndex, orgsQ.data]);

  // Editing: leaving the tab with changes asks first.
  useEffect(() => {
    if (!id || !dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [id, dirty]);

  async function next() {
    const err = problem(current);
    if (err) return toast.error(err);
    if (current === "client" && draft.mode === "prospect") {
      setBusy(true);
      try {
        const orgId = await api.addProspect(draft.brand_id, marketId, draft.prospect.trim(), draft.website.trim());
        await orgsQ.reload();
        set({
          mode: "client",
          organization_id: orgId,
          prospect: "",
          website: "",
          domain: bareDomain(draft.website),
          notDuplicate: "",
        });
        setDomains({ org: orgId, names: [] });
        toast.success(`“${draft.prospect.trim()}” added to Clients as a prospect.`);
      } catch (e) {
        setBusy(false);
        return toast.error(e instanceof Error ? e.message : String(e));
      }
      setBusy(false);
    }
    goStep(stepIndex + 1);
  }

  async function finish() {
    for (const s of STEPS) {
      const err = problem(s);
      if (err) {
        goStep(STEPS.indexOf(s));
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
      // A changed proposal has not been sent yet.
      const backToDraft = existing && existing.status !== "draft";
      if (backToDraft) await api.setStatus(saved, "draft");
      await regenerateSlides(saved, me.display_name);
      if (!id) clearSavedDraft(me.id);
      setDirty(false);
      toast.success(
        id
          ? backToDraft
            ? "Estimate saved and moved back to Draft. Send the new proposal when it is ready."
            : "Estimate saved. The proposal was rebuilt from it."
          : "Estimate created. Check the proposal, then send it.",
      );
      navigate(`/admin/seo_projects/${saved}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  /** Picking a client fills Domain from the client's domains (Domains app), else its website, else leaves it empty. */
  async function pickClient(orgId: string) {
    set({ organization_id: orgId, domain: "" });
    setDomains(null);
    if (!orgId) return;
    let names: string[] = [];
    try {
      names = await api.clientDomains(orgId);
    } catch {
      // No access to the client's domains: fall back to the website.
    }
    const website = allOrgs.find((o) => o.id === orgId)?.website;
    setDraft((d) => (d.organization_id === orgId ? { ...d, domain: clientDomain(names, website) } : d));
    setDomains({ org: orgId, names });
  }
  const otherDomains = domains?.org === draft.organization_id ? domains.names.filter((n) => n !== draft.domain) : [];

  function changeView(v: PackageView) {
    setView(v);
    writePackageView(v);
  }
  const toggle = (productId: string) => set({ picked: togglePick(offered, draft.picked, productId) });
  const isPicked = (productId: string) => draft.picked.some((p) => p.product_id === productId);
  const rate = (p: Product) => {
    const price = priceOf(p);
    return price ? `${amount(price.retail)}${p.billing_type === "monthly" ? "/mo" : " one-time"}` : "";
  };
  const isLast = stepIndex === STEPS.length - 1;
  const leaveTo = id ? `/admin/seo_projects/${id}` : "/admin/seo_projects";
  const groups = groupProducts(offered);
  const stepNav = (
    <>
      {stepIndex === 0 ? (
        <Button variant="ghost" disabled={busy} onClick={() => navigate(leaveTo)}>
          Cancel
        </Button>
      ) : (
        <Button variant="outline" disabled={busy} onClick={() => goStep(stepIndex - 1)}>
          <ChevronLeft />
          Back
        </Button>
      )}
      <span className="text-sm tabular-nums text-ink-600 xl:hidden">{amount(totals.monthly)}/mo</span>
      {isLast ? (
        <Button disabled={busy} onClick={() => void finish()}>
          {id ? "Save estimate" : "Create estimate"}
        </Button>
      ) : (
        <Button disabled={busy} onClick={() => void next()}>
          Next: {STEP_LABEL[STEPS[stepIndex + 1]]}
          <ChevronRight />
        </Button>
      )}
    </>
  );

  return (
    <div className="pb-20 xl:pb-0">
      <RecordHeader
        backTo={leaveTo}
        backLabel={id ? "Estimate" : "Estimates"}
        title={id ? `Edit ${existing?.code ?? "estimate"}` : "New estimate"}
        subtitle={
          id
            ? "Saving rebuilds the proposal slides from the templates."
            : "Three short steps. The proposal is built for you."
        }
        // New: the steps' own Next / Create is the one main button (the draft is kept as you go).
        // Edit: Save works from any step.
        mode={id ? "create" : "view"}
        busy={busy}
        saveLabel="Save estimate"
        onCancel={() => navigate(leaveTo)}
        onSave={() => void finish()}
      />
      {existing && existing.status !== "draft" && (
        <Card className="mb-5 flex items-start gap-3 border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-900">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <p>
            This estimate is marked <strong>{existing.status === "sent" ? "sent" : "lost"}</strong>. Saving changes
            moves it back to Draft, so you send the client the new proposal.
          </p>
        </Card>
      )}
      <Card className="mb-5 px-4 py-3.5 sm:px-5">
        <Stepper stretch steps={STEPS.map((s) => STEP_LABEL[s])} current={stepIndex} onStep={(i) => goStep(i)} />
      </Card>
      <div className="grid items-start gap-5 xl:grid-cols-[1fr_340px]">
        <Card className="relative z-10 min-w-0 p-5 sm:p-6">
          {current === "client" && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-ink-900">Who is this for?</h2>
                <p className="text-sm text-ink-500">Pick a client, or add a new prospect.</p>
              </div>
              {(chooseCompany || chooseMarket) && (
                <div className="grid gap-4 sm:grid-cols-2">
                  {chooseCompany && (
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
                  {chooseMarket && (
                    <FormField label="Market" htmlFor="seo-market" hint="Products and prices follow the market.">
                      <Combobox
                        id="seo-market"
                        value={draft.market_id}
                        onChange={(v) => set({ market_id: v, organization_id: "", picked: [] })}
                        options={brandMarkets.map((m) => ({ value: m.id, label: m.name }))}
                        placeholder="Choose a market"
                      />
                    </FormField>
                  )}
                </div>
              )}
              <Segmented
                className="ui-mode w-full sm:w-auto"
                value={draft.mode}
                // Switching mode clears what belonged to the other one (e.g. a website typed for a prospect).
                onChange={(v) => set({ mode: v, website: v === "prospect" ? draft.website : "" })}
                options={[
                  { value: "client", label: "Existing client" },
                  { value: "prospect", label: "New prospect" },
                  { value: "none", label: "No client yet" },
                ]}
              />
              {draft.mode === "client" && (
                <div className="space-y-4">
                  <ClientPicker
                    orgs={orgs}
                    loading={orgsQ.loading}
                    value={draft.organization_id}
                    onPick={(v) => void pickClient(v)}
                    placeOf={(o) => (o.market_id ? marketName(lookups, o.market_id) : "")}
                    where={marketId ? marketName(lookups, marketId) : null}
                  />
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
                <div className="space-y-4">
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
                        placeholder="example.com"
                        onChange={(e) => set({ website: e.target.value })}
                      />
                    </FormField>
                  </div>
                  {dups.length > 0 ? (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4" role="alert">
                      <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                        <CircleAlert className="size-4" />
                        Is this one of your clients already?
                      </p>
                      <ul className="mt-3 space-y-2">
                        {dups.map(({ org, reason }) => (
                          <li
                            key={org.id}
                            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-white/80 px-3 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-ink-900">{org.name}</p>
                              <p className="text-xs text-ink-600">
                                {reason === "website" ? "Same website" : "Similar name"}
                                {org.website ? ` · ${bareDomain(org.website)}` : ""}
                                {org.market_id ? ` · ${marketName(lookups, org.market_id)}` : ""}
                                {org.status === "prospect" ? " · Prospect" : ""}
                              </p>
                            </div>
                            {usable(org) ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  set({ mode: "client", prospect: "", website: "", notDuplicate: "" });
                                  void pickClient(org.id);
                                }}
                              >
                                Use this client
                              </Button>
                            ) : (
                              <span className="text-xs text-ink-600">
                                In another market: check with your manager first.
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                      <Button className="mt-3" size="sm" variant="ghost" onClick={() => set({ notDuplicate: dupKey })}>
                        No, it is a different business
                      </Button>
                    </div>
                  ) : (
                    <p className="text-xs text-ink-500">
                      Added to Clients as a prospect{marketId ? ` in ${marketName(lookups, marketId)}` : ""} when you
                      continue.
                    </p>
                  )}
                </div>
              )}
              {draft.mode === "none" && (
                <FormField label="Estimate name" htmlFor="seo-name" hint="You can attach a client later by editing.">
                  <Input id="seo-name" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
                </FormField>
              )}
            </div>
          )}

          {current === "products" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-ink-900">What do they need?</h2>
                  <p className="text-sm text-ink-500">Pick a package. Add extras if they need them.</p>
                </div>
                {groups.some((g) => g.subcategory && g.items.length > 1) && (
                  <Segmented
                    value={view}
                    onChange={changeView}
                    options={[
                      {
                        value: "compare",
                        label: (
                          <>
                            <Columns3 />
                            Compare
                          </>
                        ),
                      },
                      {
                        value: "list",
                        label: (
                          <>
                            <List />
                            List
                          </>
                        ),
                      },
                    ]}
                  />
                )}
              </div>
              {campaigns.length > 1 && (
                <FormField label="Campaign">
                  <ChoiceCards
                    name="Campaign"
                    columns={campaigns.length > 2 ? 3 : 2}
                    value={[draft.campaign_id]}
                    onToggle={(v) => set({ campaign_id: v, picked: v === draft.campaign_id ? draft.picked : [] })}
                    options={campaigns.map((c) => ({ value: c.id, title: c.name, description: c.description }))}
                  />
                </FormField>
              )}
              {!campaigns.length && (
                <p className="text-sm text-ink-600">No active campaigns yet. Ask an administrator to add one.</p>
              )}
              {draft.campaign_id && !offered.length && (
                <p className="text-sm text-ink-600">No products are offered in this market yet.</p>
              )}
              {groups.map((g) =>
                g.subcategory && g.items.length > 1 && view === "compare" ? (
                  <ComparePackages
                    key={g.key}
                    title={g.subcategory}
                    packages={g.items}
                    rate={rate}
                    isPicked={isPicked}
                    onToggle={toggle}
                  />
                ) : (
                  <section key={g.key} className="space-y-2">
                    {g.subcategory && (
                      <h3 className="text-sm font-semibold text-ink-800">
                        {g.subcategory} <span className="font-normal text-ink-500">· choose one package</span>
                      </h3>
                    )}
                    <ChoiceCards
                      name={g.subcategory ?? g.items[0].name}
                      multiple
                      columns={g.items.length > 2 ? 3 : 2}
                      value={draft.picked.map((p) => p.product_id)}
                      onToggle={toggle}
                      options={g.items.map((p) => ({
                        value: p.id,
                        title: p.name,
                        description: p.description,
                        aside: rate(p),
                      }))}
                    />
                  </section>
                ),
              )}
            </div>
          )}

          {current === "terms" && (
            <div className="space-y-5">
              <div>
                <h2 className="font-display text-xl font-bold text-ink-900">When does it start?</h2>
                <p className="text-sm text-ink-500">Set the start month and how long each product runs.</p>
              </div>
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
                        {amount(lineTotal(it))}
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

          {/* Back / Next: at the end of the card on wide screens. */}
          <div className="mt-8 hidden items-center justify-between gap-3 border-t border-ink-100 pt-5 xl:flex">
            {stepNav}
          </div>
        </Card>

        <EstimateSummary
          className="xl:sticky xl:top-28"
          monthly={totals.monthly}
          hint={items.length ? undefined : "Pick a package and the price shows here."}
          lines={[
            ...items.map((i) => ({
              label: i.product.name,
              value: `${amount(i.retail_price)}${i.billing_type === "monthly" ? "/mo" : ""}`,
            })),
            ...(totals.oneTime ? [{ label: "One time", value: amount(totals.oneTime) }] : []),
            ...(schedule.length
              ? [
                  {
                    label: `Contract total, ${schedule.length} months`,
                    value: amount(totals.contractTotal),
                    strong: true,
                  },
                ]
              : []),
            ...(showCost && items.length
              ? [
                  { label: "Cost", value: amount(totals.wholesaleTotal), muted: true },
                  { label: "Margin", value: amount(totals.margin), muted: true },
                ]
              : []),
          ]}
        />
      </div>
      {/* Phones and tablets: Back / Next fixed to the bottom, with the monthly total. */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-ink-200 bg-white px-4 py-3 shadow-[0_-4px_16px_-8px_rgb(0_0_0/0.15)] xl:hidden">
        {stepNav}
      </div>
    </div>
  );
}

/** Packages of one group side by side: price, choose, what makes each different; what all include, once. */
function ComparePackages({
  title,
  packages,
  rate,
  isPicked,
  onToggle,
}: {
  title: string;
  packages: Product[];
  rate: (p: Product) => string;
  isPicked: (id: string) => boolean;
  onToggle: (id: string) => void;
}) {
  const { common, differing } = splitFeatures(
    packages.map((p) => ({ id: p.id, features: p.seo_product_features.map((f) => f.label) })),
  );
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold text-ink-800">
        {title} <span className="font-normal text-ink-500">· choose one package</span>
      </h3>
      <div
        role="radiogroup"
        aria-label={title}
        className={cn("grid gap-3 sm:grid-cols-2", packages.length > 2 && "lg:grid-cols-3")}
      >
        {packages.map((p) => {
          const on = isPicked(p.id);
          const extra = differing.get(p.id) ?? [];
          return (
            <div
              key={p.id}
              className={cn(
                "flex flex-col rounded-xl border bg-white p-4",
                on ? "border-brand-500 bg-brand-50 ring-2 ring-brand-500/20" : "border-ink-200",
              )}
            >
              <p className="font-semibold text-ink-900">{p.name}</p>
              <p className="mt-0.5 text-lg font-semibold tabular-nums text-ink-900">{rate(p)}</p>
              {p.description && <p className="mt-1 text-sm text-ink-600">{p.description}</p>}
              {extra.length > 0 && (
                <ul className="mt-3 space-y-1.5 text-sm text-ink-800">
                  {extra.map((f) => (
                    <li key={f} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-brand-600" />
                      {f}
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-auto pt-4">
                <Button
                  role="radio"
                  aria-checked={on}
                  // Not a primary: Next is the one main button of the step.
                  className={cn("w-full", on && "border-brand-500 bg-white text-brand-700 hover:bg-white")}
                  variant="outline"
                  onClick={() => onToggle(p.id)}
                >
                  {on ? (
                    <>
                      <Check />
                      Chosen
                    </>
                  ) : (
                    "Choose"
                  )}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
      {common.length > 0 && (
        <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-4">
          <p className="mb-2 text-xs font-semibold text-ink-700">Every package includes</p>
          <ul className="grid gap-x-6 gap-y-1.5 text-sm text-ink-700 sm:grid-cols-2">
            {common.map((f) => (
              <li key={f} className="flex gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-ink-400" />
                {f}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/**
 * Existing client, as the kit shows it: a search box over a short list of client cards (initials, market,
 * website). Typing narrows the list; only the first matches show so a long client list stays quick to scan.
 */
function ClientPicker({
  orgs,
  loading,
  value,
  onPick,
  placeOf,
  where,
}: {
  orgs: Org[];
  loading: boolean;
  value: string;
  onPick: (id: string) => void;
  placeOf: (o: Org) => string;
  where: string | null;
}) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = orgs
    .filter((o) => words.every((w) => `${o.name} ${o.website ?? ""}`.toLowerCase().includes(w)))
    .toSorted((a, b) => Number(b.id === value) - Number(a.id === value) || a.name.localeCompare(b.name));
  const shown = matches.slice(0, SHOW_CLIENTS);
  return (
    <div>
      <FormField label="Find a client" htmlFor="seo-client" hint={where ? `Clients in ${where}.` : undefined}>
        <Input
          id="seo-client"
          type="search"
          value={q}
          placeholder={loading ? "Loading clients…" : "Start typing a name"}
          onChange={(e) => setQ(e.target.value)}
          autoComplete="off"
        />
      </FormField>
      <div role="radiogroup" aria-label="Client" className="mt-3 space-y-2">
        {shown.map((o) => {
          const on = o.id === value;
          const meta = [placeOf(o), o.website ? bareDomain(o.website) : "", o.status === "prospect" ? "Prospect" : ""]
            .filter(Boolean)
            .join(" · ");
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onPick(on ? "" : o.id)}
              className={cn(
                "ui-pick flex w-full items-center gap-3 rounded-xl border bg-white px-4 py-3 text-left transition",
                on ? "border-brand-500 ring-2 ring-brand-500/20" : "border-ink-100 hover:border-ink-300",
              )}
            >
              <Avatar name={o.name} className="rounded-xl" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink-900">{o.name}</span>
                {meta && <span className="block truncate text-sm text-ink-500">{meta}</span>}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full border-2",
                  on ? "border-brand-600 bg-brand-600 text-white" : "border-ink-300",
                )}
              >
                {on && <Check className="size-3" />}
              </span>
            </button>
          );
        })}
        {!loading && shown.length === 0 && (
          <p className="rounded-xl border border-dashed border-ink-200 px-4 py-5 text-center text-sm text-ink-500">
            {q ? `No client matches “${q}”. Check the spelling, or add them as a new prospect.` : "No clients yet."}
          </p>
        )}
        {matches.length > shown.length && (
          <p className="px-1 text-xs text-ink-500">
            Showing {shown.length} of {matches.length}. Type to narrow the list.
          </p>
        )}
      </div>
    </div>
  );
}

const SHOW_CLIENTS = 6;
