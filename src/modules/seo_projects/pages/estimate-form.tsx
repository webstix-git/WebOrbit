import { Fragment, useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, CircleAlert, Layers, Plus, TriangleAlert } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { brand as site } from "@/platform/brand/brand";
import { RecordHeader } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Combobox } from "@/components/ui/combobox";
import { Input, Segmented, Textarea } from "@/components/ui/field";
import { FormField } from "@/components/ui/form-field";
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
import { OrgAvatar } from "../components/org-avatar";
import { findDuplicates, nameTokens, specRows, specSummary, splitFeatures } from "../lib/flow";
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
  /** Who the proposal is for at the client (optional). */
  contact_name: string;
  contact_email: string;
  campaign_id: string;
  start_month: string;
  notes: string;
  picked: PickedItem[];
  /** "name|website" the rep said is not one of the similar existing clients. */
  notDuplicate: string;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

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
      contact_name: existing.contact_name ?? "",
      contact_email: existing.contact_email ?? "",
      campaign_id: existing.campaign_id,
      start_month: existing.start_month,
      notes: existing.notes ?? "",
      picked: existing.seo_estimate_items
        .filter((i) => i.product_id)
        .map((i) => ({ product_id: i.product_id!, term_months: i.term_months, start_offset: i.start_offset })),
      notDuplicate: "",
    };
  const saved = readSavedDraft<Draft>(me.id);
  // Drafts saved on this device before the contact fields existed have none.
  if (saved)
    return {
      ...saved.draft,
      contact_name: saved.draft.contact_name ?? "",
      contact_email: saved.draft.contact_email ?? "",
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
    contact_name: "",
    contact_email: "",
    campaign_id: campaigns.length === 1 ? campaigns[0].id : "",
    // Most work starts the month after the estimate.
    start_month: addMonths(firstOfMonth(), 1),
    notes: "",
    picked: [],
    notDuplicate: "",
  };
}

function Wizard({ id, data }: { id: string | undefined; data: Loaded }) {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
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
  // Clients in any of my markets: picking one sets the estimate's market from the client.
  const orgs = allOrgs.filter((o) => !hasMarkets || !o.market_id || brandMarkets.some((m) => m.id === o.market_id));
  const pickedOrg = allOrgs.find((o) => o.id === draft.organization_id);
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
      if (draft.mode === "client" && !draft.organization_id) return "Choose a client to continue.";
      if (hasMarkets && !draft.market_id) return "Choose a market.";
      if (draft.mode === "prospect" && !draft.prospect.trim()) return "Give the prospect a name.";
      if (draft.mode === "prospect" && dups.length)
        return "Check the similar clients first: use one, or say it is a different business.";
      if (draft.mode === "none" && !draft.name.trim()) return "Give the estimate a name.";
      if (draft.contact_email.trim() && !EMAIL.test(draft.contact_email.trim()))
        return "Check the contact email, or leave it empty.";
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
        contact_name: draft.contact_name.trim(),
        contact_email: draft.contact_email.trim(),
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
    const org = allOrgs.find((o) => o.id === orgId);
    const market = hasMarkets && org?.market_id ? org.market_id : draft.market_id;
    set({
      organization_id: orgId,
      domain: "",
      market_id: market,
      // Prices follow the market: a different market clears the products picked so far.
      picked: market === draft.market_id ? draft.picked : [],
    });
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
  // Groups of 2+ packages are "pick one"; everything else is an add-on.
  const packageGroups = groups.filter((g) => g.subcategory && g.items.length > 1);
  const addOns = groups.filter((g) => !(g.subcategory && g.items.length > 1)).flatMap((g) => g.items);
  const campaign = campaigns.find((c) => c.id === draft.campaign_id);
  const clientName =
    draft.mode === "client"
      ? allOrgs.find((o) => o.id === draft.organization_id)?.name
      : draft.mode === "prospect"
        ? draft.prospect.trim()
        : draft.name.trim();
  const monthlyItems = draft.picked.filter((p) =>
    items.some((i) => i.product.id === p.product_id && i.billing_type === "monthly"),
  );
  const terms = new Set(monthlyItems.map((p) => p.term_months));
  const sharedTerm = terms.size === 1 ? monthlyItems[0].term_months : null;
  const [perItem, setPerItem] = useState(
    () =>
      (sharedTerm !== null && !TERMS.includes(sharedTerm)) ||
      terms.size > 1 ||
      draft.picked.some((p) => p.start_offset > 0),
  );
  /** One contract length for every monthly product (and all start in the first month). */
  function setTerm(n: number) {
    setPerItem(false);
    set({
      picked: draft.picked.map((p) =>
        monthlyItems.some((m) => m.product_id === p.product_id) ? { ...p, term_months: n, start_offset: 0 } : p,
      ),
    });
  }
  // An existing client brings its market; one without a market (or "No client yet") needs it chosen.
  const clientNeedsMarket =
    chooseMarket && (draft.mode === "none" || (!!draft.organization_id && !pickedOrg?.market_id));
  const marketField = chooseMarket ? (
    <FormField label="Market" htmlFor="seo-market" hint="Products and prices follow the market.">
      <Combobox
        id="seo-market"
        value={draft.market_id}
        onChange={(v) => set({ market_id: v, organization_id: "", picked: [] })}
        options={brandMarkets.map((m) => ({ value: m.id, label: m.name }))}
        placeholder="Choose a market"
      />
    </FormField>
  ) : hasMarkets && marketId && draft.mode === "prospect" ? (
    <div>
      <p className="mb-1.5 text-xs font-medium text-ink-700">Market</p>
      <p className="text-sm text-ink-900">{marketName(lookups, marketId)}</p>
    </div>
  ) : null;
  const stepNav = (
    <>
      {stepIndex === 0 ? (
        <Button variant="outline" disabled={busy} onClick={() => navigate(leaveTo)}>
          Cancel
        </Button>
      ) : (
        <Button variant="outline" disabled={busy} onClick={() => goStep(stepIndex - 1)}>
          <ChevronLeft />
          Back
        </Button>
      )}
      {items.length > 0 && (
        <span className="ml-auto text-sm font-bold text-ink-900 tabular-nums xl:hidden">
          {amount(totals.monthly)}/mo
        </span>
      )}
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
              <StepHead title="Who is this for?" text="Pick a client, or add a new prospect." />
              {draft.mode === "client" && clientNeedsMarket && marketField}
              <Segmented
                className="ui-mode w-full sm:w-auto"
                value={draft.mode}
                // Switching mode clears what belonged to the other one (e.g. a website typed for a prospect).
                onChange={(v) => set({ mode: v, website: v === "prospect" ? draft.website : "" })}
                options={[
                  { value: "client" as const, label: "Existing client" },
                  { value: "prospect" as const, label: "New prospect" },
                  // Only an older estimate saved without a client keeps this choice.
                  ...(existing && !existing.organization_id
                    ? [{ value: "none" as const, label: "No client yet" }]
                    : []),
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
                  />
                  {draft.organization_id && (
                    <FormField
                      className="max-w-md"
                      label="Website"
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
                          "Printed on the proposal. Change it if the client uses another site."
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
                <div className="max-w-md space-y-4">
                  <FormField label="Business name" htmlFor="seo-prospect">
                    <Input
                      id="seo-prospect"
                      value={draft.prospect}
                      autoComplete="off"
                      onChange={(e) => set({ prospect: e.target.value })}
                    />
                  </FormField>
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
                  ) : null}
                  {marketField}
                  <FormField
                    label={
                      <>
                        Website <span className="ui-label-note">(optional)</span>
                      </>
                    }
                    htmlFor="seo-website"
                  >
                    <Input
                      id="seo-website"
                      value={draft.website}
                      placeholder="example.com"
                      onChange={(e) => set({ website: e.target.value })}
                    />
                  </FormField>
                  <p className="text-xs text-ink-500">They are added to Clients as a prospect when you continue.</p>
                </div>
              )}
              {draft.mode === "none" && (
                <FormField label="Estimate name" htmlFor="seo-name" hint="You can attach a client later by editing.">
                  <Input id="seo-name" value={draft.name} onChange={(e) => set({ name: e.target.value })} />
                </FormField>
              )}
              {(draft.mode !== "client" || draft.organization_id) && (
                <div className="max-w-xl space-y-2">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Contact name" htmlFor="seo-contact-name">
                      <Input
                        id="seo-contact-name"
                        value={draft.contact_name}
                        autoComplete="off"
                        onChange={(e) => set({ contact_name: e.target.value })}
                      />
                    </FormField>
                    <FormField label="Contact email" htmlFor="seo-contact-email">
                      <Input
                        id="seo-contact-email"
                        type="email"
                        value={draft.contact_email}
                        autoComplete="off"
                        onChange={(e) => set({ contact_email: e.target.value })}
                      />
                    </FormField>
                  </div>
                  <p className="text-xs text-ink-500">Who you will send the proposal to. Optional.</p>
                </div>
              )}
            </div>
          )}

          {current === "products" && (
            <div className="space-y-6">
              <StepHead
                title="What are they getting?"
                text={`${campaign?.name ?? "Campaign"} prices${marketId ? ` for ${marketName(lookups, marketId)}` : ""}.`}
              />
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
              {packageGroups.map((g, gi) => (
                <section key={g.key} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-display text-lg font-extrabold tracking-tight text-ink-900">
                      {packageGroups.length > 1 ? g.subcategory : "Package"}
                      <small className="ml-2 font-sans text-[13px] font-medium tracking-normal text-ink-500">
                        pick one
                      </small>
                    </h3>
                    {gi === 0 && (
                      <Segmented
                        className="ui-mode ui-mode-sm"
                        value={view}
                        onChange={changeView}
                        options={[
                          { value: "compare", label: "Compare" },
                          { value: "list", label: "List" },
                        ]}
                      />
                    )}
                  </div>
                  {view === "compare" ? (
                    <ComparePackages
                      title={g.subcategory ?? "Package"}
                      packages={g.items}
                      retail={(p) => priceOf(p)?.retail ?? 0}
                      isPicked={isPicked}
                      onToggle={toggle}
                    />
                  ) : (
                    <div>
                      <div role="radiogroup" aria-label={g.subcategory ?? "Package"} className="space-y-2.5">
                        {g.items.map((p) => (
                          <PickRow
                            key={p.id}
                            kind="radio"
                            product={p}
                            retail={priceOf(p)?.retail ?? 0}
                            detail={specSummary(rowsFor(g.items), p.id) || (p.description ?? "")}
                            on={isPicked(p.id)}
                            onToggle={() => toggle(p.id)}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        className="mt-1 text-sm font-semibold text-brand-600 underline-offset-2 hover:underline"
                        onClick={() => changeView("compare")}
                      >
                        Compare packages side by side
                      </button>
                    </div>
                  )}
                </section>
              ))}
              {addOns.length > 0 && (
                <section className="space-y-3">
                  <h3 className="font-display text-lg font-extrabold tracking-tight text-ink-900">
                    {packageGroups.length ? "Add-ons" : "Products"}
                    <small className="ml-2 font-sans text-[13px] font-medium tracking-normal text-ink-500">
                      optional
                    </small>
                  </h3>
                  <div className="space-y-2.5">
                    {addOns.map((p) => (
                      <PickRow
                        key={p.id}
                        kind="checkbox"
                        product={p}
                        retail={priceOf(p)?.retail ?? 0}
                        detail={p.description ?? ""}
                        on={isPicked(p.id)}
                        onToggle={() => toggle(p.id)}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {current === "terms" && (
            <div className="space-y-5">
              <StepHead
                title="When does it start, and for how long?"
                text="Most estimates use one length for everything."
              />
              <FormField label="Start month" htmlFor="seo-start" className="max-w-xs">
                <Combobox
                  id="seo-start"
                  clearable={false}
                  value={draft.start_month}
                  onChange={(v) => v && set({ start_month: v })}
                  options={startMonths(draft.start_month).map((m) => ({ value: m, label: monthLabel(m, 0, "long") }))}
                />
              </FormField>
              {monthlyItems.length ? (
                <div>
                  <p className="ui-label mb-1.5 text-sm font-semibold text-ink-900" id="seo-term">
                    Contract length
                  </p>
                  <Segmented
                    className="ui-mode w-full sm:w-auto"
                    value={perItem ? "" : String(sharedTerm ?? "")}
                    onChange={(v) => setTerm(Number(v))}
                    options={TERMS.map((n) => ({ value: String(n), label: `${n} months` }))}
                  />
                  <div className="mt-2">
                    <button
                      type="button"
                      className="text-sm font-semibold text-brand-600 underline-offset-2 hover:underline"
                      onClick={() =>
                        perItem ? setTerm(TERMS.includes(sharedTerm ?? 0) ? sharedTerm! : 12) : setPerItem(true)
                      }
                    >
                      {perItem ? "Use one length for everything" : "Set a length per product"}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-ink-600">Only one-time items are picked, so there is no contract length.</p>
              )}
              {perItem && (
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
              )}
              <FormField
                label={
                  <>
                    Notes <span className="ui-label-note">(for staff, not on the proposal)</span>
                  </>
                }
                htmlFor="seo-notes"
              >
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
          <div className="mt-8 hidden items-center justify-between gap-3 border-t border-ink-200 pt-5 xl:flex">
            {stepNav}
          </div>
        </Card>

        <EstimateSummary
          className="xl:sticky xl:top-28"
          monthly={totals.monthly}
          hint={items.length ? undefined : "Pick a package and the price shows here."}
          footer={clientName ? `For ${clientName}${marketId ? ` · ${marketName(lookups, marketId)}` : ""}` : undefined}
          lines={[
            ...items.map((i) => ({
              label: (
                <>
                  {i.product.name}{" "}
                  <span className="ui-chip ml-1 rounded-full bg-violet-50 px-2 py-px text-[11.5px] font-bold whitespace-nowrap text-violet-700">
                    {i.billing_type === "monthly" ? `${i.term_months} mo` : "one time"}
                  </span>
                </>
              ),
              value: `${amount(i.retail_price)}${i.billing_type === "monthly" ? "/mo" : ""}`,
            })),
            ...(totals.oneTime ? [{ label: "One time", value: amount(totals.oneTime) }] : []),
            ...(schedule.length
              ? [
                  {
                    label: "Contract total",
                    value: amount(totals.contractTotal),
                    strong: true,
                  },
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

/** Packages of one group side by side: a column per package (price, Choose), a row per topic that differs. */
function ComparePackages({
  title,
  packages,
  retail,
  isPicked,
  onToggle,
}: {
  title: string;
  packages: Product[];
  retail: (p: Product) => number;
  isPicked: (id: string) => boolean;
  onToggle: (id: string) => void;
}) {
  const rows = rowsFor(packages);
  const { common } = splitFeatures(featuresOf(packages));
  const cell = "flex items-center border-t border-ink-200/70 px-3.5 py-2.5 text-sm";
  return (
    <div>
      <div className="overflow-x-auto rounded-[18px]">
        <div
          role="radiogroup"
          aria-label={title}
          className="ui-compare grid min-w-[560px] rounded-[18px] border border-white bg-white/80"
          style={{ gridTemplateColumns: `minmax(150px,1.25fr) repeat(${packages.length}, minmax(118px,1fr))` }}
        >
          <div aria-hidden="true" />
          {packages.map((p) => {
            const on = isPicked(p.id);
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onToggle(p.id)}
                className={cn(
                  "flex flex-col items-center justify-end gap-1.5 px-3 pt-4 pb-3.5 text-center transition-colors hover:bg-brand-50/70",
                  on && "bg-brand-50",
                )}
              >
                <span className="text-[15.5px] font-extrabold tracking-tight text-ink-900">{p.name}</span>
                <span className="text-[22px] leading-tight font-extrabold tracking-tight text-emerald-700 tabular-nums">
                  {amount(retail(p))}
                  {p.billing_type === "monthly" && (
                    <small className="text-[13px] font-semibold text-ink-500">/mo</small>
                  )}
                </span>
                <span
                  className={cn(
                    "mt-1 inline-flex h-8 items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-semibold [&_svg]:size-3.5",
                    on
                      ? "ui-chosen border-brand-600 bg-brand-600 text-white shadow-sm"
                      : "border-ink-200 bg-white text-ink-800",
                  )}
                >
                  {on && <Check />}
                  {on ? "Chosen" : "Choose"}
                </span>
              </button>
            );
          })}
          {rows.map((r) => (
            <Fragment key={r.label}>
              <div className={cn(cell, "font-medium text-ink-700")}>{r.label}</div>
              {packages.map((p) => {
                const v = r.cells.get(p.id);
                return (
                  <div
                    key={p.id}
                    className={cn(
                      cell,
                      "justify-center text-center tabular-nums",
                      v ? "font-semibold text-ink-900" : "font-normal text-ink-500",
                      isPicked(p.id) && "bg-brand-50",
                    )}
                  >
                    {v === true ? (
                      <>
                        <Check className="size-[18px] text-emerald-600" />
                        <span className="sr-only">Included</span>
                      </>
                    ) : (
                      (v ?? "Not included")
                    )}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
      {common.length > 0 && (
        <div className="mt-3 rounded-2xl border border-white bg-white/60 px-4 py-3.5">
          <p className="mb-2 text-sm font-bold text-ink-900">Every package includes</p>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-x-[18px] gap-y-1.5 text-[13.5px] text-ink-700">
            {common.map((f) => (
              <li key={f} className="flex items-start gap-2">
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                {f}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const featuresOf = (packages: Product[]) =>
  packages.map((p) => ({ id: p.id, features: p.seo_product_features.map((f) => f.label) }));
const rowsFor = (packages: Product[]) => specRows(featuresOf(packages));

/** One product to pick: icon tile, name and detail, price (green), then a radio dot or a checkbox. */
function PickRow({
  kind,
  product,
  retail,
  detail,
  on,
  onToggle,
}: {
  kind: "radio" | "checkbox";
  product: Product;
  retail: number;
  detail: string;
  on: boolean;
  onToggle: () => void;
}) {
  const Icon = kind === "radio" ? Layers : Plus;
  const monthly = product.billing_type === "monthly";
  return (
    <button
      type="button"
      role={kind}
      aria-checked={on}
      onClick={onToggle}
      className={cn(
        "ui-pick flex w-full items-center gap-3.5 rounded-2xl border bg-white/80 px-4 py-3.5 text-left transition",
        on ? "border-brand-500 ring-2 ring-brand-500/20" : "border-white hover:bg-brand-50",
      )}
    >
      <span className="ui-section-icon grid size-10 shrink-0 place-items-center rounded-xl border border-ink-200 bg-white text-ink-600">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15.5px] font-bold text-ink-900">{product.name}</span>
        {detail && (
          <span
            className={cn(
              "block",
              kind === "radio" ? "mt-1.5 text-[13px] text-ink-700" : "mt-0.5 text-sm text-ink-600",
            )}
          >
            {detail}
          </span>
        )}
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-[15px] font-extrabold whitespace-nowrap text-emerald-700 tabular-nums">
          {amount(retail)}
          {monthly ? "/mo" : ""}
        </span>
        <span className="block text-xs font-medium text-ink-600">{monthly ? "monthly" : "one time"}</span>
      </span>
      <span
        aria-hidden="true"
        className={cn(
          "grid size-5 shrink-0 place-items-center border-2",
          kind === "checkbox" ? "rounded-md" : "rounded-full",
          on ? "border-brand-600 bg-brand-600 text-white" : "border-ink-300",
        )}
      >
        {on && <Check className="size-3" />}
      </span>
    </button>
  );
}

/** A step's title and one line under it. */
function StepHead({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h2 className="ui-step-title font-display text-xl font-bold text-ink-900">{title}</h2>
      <p className="ui-step-text text-sm text-ink-500">{text}</p>
    </div>
  );
}

const TERMS = [6, 12, 24];

/** The next 12 months to start in (and the saved one, if it is earlier). */
function startMonths(current: string): string[] {
  const first = firstOfMonth();
  const list = Array.from({ length: 12 }, (_, i) => addMonths(first, i));
  return current < first ? [current, ...list] : list;
}

/** YYYY-MM-01 `offset` months after `start`. */
function addMonths(start: string, offset: number): string {
  const [y, m] = start.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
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
}: {
  orgs: Org[];
  loading: boolean;
  value: string;
  onPick: (id: string) => void;
  placeOf: (o: Org) => string;
}) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = orgs
    .filter((o) => words.every((w) => `${o.name} ${o.website ?? ""}`.toLowerCase().includes(w)))
    .toSorted((a, b) => Number(b.id === value) - Number(a.id === value) || a.name.localeCompare(b.name));
  const shown = matches.slice(0, SHOW_CLIENTS);
  return (
    <div>
      <FormField label="Find a client" htmlFor="seo-client">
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
                on ? "border-brand-500 ring-2 ring-brand-500/20" : "border-ink-100",
              )}
            >
              <OrgAvatar name={o.name} />
              <span className="min-w-0 flex-1">
                <span className="ui-pick-name block truncate font-semibold text-ink-900">{o.name}</span>
                {meta && <span className="ui-pick-meta block truncate text-sm text-ink-500">{meta}</span>}
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  "ui-radio-dot grid size-5 shrink-0 place-items-center rounded-full border-2",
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
