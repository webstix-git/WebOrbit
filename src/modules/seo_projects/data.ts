import { brandConfig } from "@/platform/brand/brand";
import { can, scopeOf } from "@/platform/permissions/can";
import type { Me } from "@/platform/types";
import { api, type Campaign, type Estimate, type Market, type Person, type Product } from "./api";
import { estimateTotals, toPriced } from "./lib/pricing";
import { buildSlides } from "./lib/slides";

/** Lists most screens need, loaded once per visit (useQuery key `seo:lookups:<me>`). */
export interface Lookups {
  markets: Market[];
  campaigns: Campaign[];
  people: Person[];
}
export const loadLookups = async (): Promise<Lookups> => {
  const [markets, campaigns, people] = await Promise.all([api.markets(), api.campaigns(), api.people()]);
  return { markets, campaigns, people };
};

export const marketName = (l: Lookups | undefined, id: string | null) =>
  id ? (l?.markets.find((m) => m.id === id)?.name ?? "—") : "—";
export const personName = (l: Lookups | undefined, id: string | null) =>
  id ? (l?.people.find((p) => p.id === id)?.name ?? "—") : "—";
/** Market, or the company name for brands without markets (WebStix). */
export const placeOf = (l: Lookups | undefined, brandId: string, marketId: string | null) =>
  marketId ? marketName(l, marketId) : brandConfig(brandId).name;

/** Markets someone may make estimates in for a brand: all active ones, or only theirs for market-scoped roles. */
export function marketsFor(me: Me, markets: Market[], brandId: string): Market[] {
  const active = markets.filter((m) => m.brand_id === brandId && m.is_active);
  const scope = scopeOf(me, "seo_projects.create");
  return scope === "all" || me.is_super_admin ? active : active.filter((m) => me.markets.includes(m.id));
}

export const canSeeCost = (me: Me | null) => can(me, "seo_projects.view_cost");

export function totalsOf(e: Estimate) {
  return estimateTotals(e.seo_estimate_items.map((i) => toPriced({ ...i, wholesale_price: 0 })));
}

/** Rebuild an estimate's proposal slides from its brand's templates (after the wizard saves). */
export async function regenerateSlides(estimateId: string, repName: string) {
  const [e, templates, lookups] = await Promise.all([api.estimate(estimateId), api.templates(), loadLookups()]);
  const productIds = e.seo_estimate_items.map((i) => i.product_id).filter((x): x is string => !!x);
  const [products, orgs] = await Promise.all([
    productIds.length ? api.products() : Promise.resolve([] as Product[]),
    api.orgsByIds(e.organization_id ? [e.organization_id] : []),
  ]);
  const rows = buildSlides(
    templates.filter((t) => t.brand_id === e.brand_id && t.is_enabled).toSorted((a, b) => a.sort_order - b.sort_order),
    {
      client: orgs[0]?.name ?? e.name,
      market: e.market_id ? marketName(lookups, e.market_id) : "",
      campaign: lookups.campaigns.find((c) => c.id === e.campaign_id)?.name ?? "",
      rep: repName,
      date: new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
      items: e.seo_estimate_items.map((i) => ({ product_id: i.product_id, product_name: i.product_name })),
      products: products.filter((p) => productIds.includes(p.id)),
    },
  );
  await api.replaceSlides(estimateId, rows);
}

/** A UTC timestamp shown in the person's time zone (golden rule 8). */
export function when(iso: string | null, timezone: string, withTime = false) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    timeZone: timezone || undefined,
    month: "short",
    day: "2-digit",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
}
