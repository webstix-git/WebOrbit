import { supabase } from "@/platform/supabase";
import { unwrap } from "@/platform/data/use-query";
import type { BillingType } from "./lib/pricing";
import type { SlideType } from "./lib/slides";

/** Data access for SEO Projects. Estimates and items are written only through the RPCs (prices set server-side). */

export type EstimateStatus = "draft" | "sent" | "approved" | "lost";
export type OrderStatus = "active" | "completed";

export interface Market {
  id: string;
  brand_id: string;
  name: string;
  is_active: boolean;
}
export interface Campaign {
  id: string;
  brand_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
  sort_order: number;
}
export interface Feature {
  id: string;
  label: string;
  sort_order: number;
}
export interface Price {
  id: string;
  product_id: string;
  market_id: string | null;
  is_enabled: boolean;
  retail: number;
}
export interface Product {
  id: string;
  brand_id: string;
  campaign_id: string;
  name: string;
  description: string;
  details: string;
  billing_type: BillingType;
  default_term_months: number;
  subcategory: string | null;
  is_active: boolean;
  sort_order: number;
  deleted_at: string | null;
  seo_product_features: Feature[];
  seo_product_prices: Price[];
}
export interface Item {
  id: string;
  product_id: string | null;
  product_name: string;
  billing_type: BillingType;
  quantity: number;
  term_months: number;
  start_offset: number;
  retail_price: number;
  sort_order: number;
}
export interface Estimate {
  id: string;
  code: string;
  brand_id: string;
  market_id: string | null;
  organization_id: string | null;
  name: string;
  domain: string | null;
  /** Who the proposal is for at the client. */
  contact_name: string | null;
  contact_email: string | null;
  campaign_id: string;
  status: EstimateStatus;
  /** Why it was lost (set when marked lost, cleared on reopen). */
  lost_reason: string | null;
  start_month: string;
  notes: string | null;
  approved_at: string | null;
  created_at: string;
  created_by: string | null;
  /** Last change; for a sent estimate, when it was sent or last followed up (flow.ts). */
  updated_at: string;
  updated_by: string | null;
  seo_estimate_items: Item[];
  seo_orders: { id: string; code: string } | null;
}
export interface Org {
  id: string;
  name: string;
  brand_id: string;
  market_id: string | null;
  website: string | null;
  status: string;
}
export interface Person {
  id: string;
  name: string;
  brand_id: string;
}
export interface Template {
  id: string;
  brand_id: string;
  slide_type: SlideType;
  label: string;
  title: string;
  body: string;
  image_path: string | null;
  sort_order: number;
  is_enabled: boolean;
}
export interface Slide {
  id: string;
  estimate_id: string;
  slide_type: SlideType;
  product_id: string | null;
  title: string;
  body: string;
  image_path: string | null;
  sort_order: number;
}
export interface Order {
  id: string;
  code: string;
  /** Client (or estimate) name, readable by clients too */
  name: string;
  estimate_id: string;
  brand_id: string;
  market_id: string | null;
  organization_id: string | null;
  status: OrderStatus;
  created_at: string;
  /** When it last changed: for a completed project, when it was completed. */
  updated_at: string;
}
export interface Member {
  id: string;
  profile_id: string;
  display_name: string;
  kind: "staff" | "client";
  /** Webstix, Midwest Family Support, or the client's name */
  company: string;
}
export interface Report {
  id: string;
  name: string;
  report_date: string;
  url: string;
  /** When the link was shared, and by whom. */
  created_at: string;
  shared_by_name: string;
}
/** A client's first open of a report (staff only can read these). */
export interface ReportView {
  report_id: string;
  display_name: string;
  first_opened_at: string;
}

const ITEM_COLS =
  "id, product_id, product_name, billing_type, quantity, term_months, start_offset, retail_price, sort_order";
const EST_COLS = `id, code, brand_id, market_id, organization_id, name, domain, contact_name, contact_email, campaign_id, status,
  lost_reason, start_month, notes, approved_at, created_at, created_by, updated_at, updated_by, seo_estimate_items(${ITEM_COLS}), seo_orders(id, code)`;
const PRODUCT_COLS = `id, brand_id, campaign_id, name, description, details, billing_type, default_term_months, subcategory,
  is_active, sort_order, deleted_at, seo_product_features(id, label, sort_order),
  seo_product_prices(id, product_id, market_id, is_enabled, retail)`;
const ORDER_COLS = "id, code, name, estimate_id, brand_id, market_id, organization_id, status, created_at, updated_at";
const BUCKET = "seo-proposals";

const num = <T extends object>(row: T, keys: (keyof T)[]): T => {
  const out = { ...row };
  for (const k of keys) out[k] = Number(out[k]) as T[keyof T];
  return out;
};
const fixItems = (e: Estimate): Estimate => ({
  ...e,
  seo_estimate_items: e.seo_estimate_items
    .map((i) => num(i, ["quantity", "term_months", "start_offset", "retail_price"]))
    .toSorted((a, b) => a.sort_order - b.sort_order),
});
const fixProduct = (p: Product): Product => ({
  ...p,
  seo_product_features: p.seo_product_features.toSorted((a, b) => a.sort_order - b.sort_order),
  seo_product_prices: p.seo_product_prices.map((x) => num(x, ["retail"])),
});
const rpcError = (e: { message: string } | null) => {
  if (e) throw new Error(e.message);
};

export const api = {
  // ---------- lookups ----------
  markets: () =>
    supabase.from("markets").select("id, brand_id, name, is_active").order("name").then(unwrap) as Promise<Market[]>,
  campaigns: () =>
    supabase
      .from("seo_campaigns")
      .select("id, brand_id, name, description, is_active, sort_order")
      .order("sort_order")
      .then(unwrap) as Promise<Campaign[]>,
  products: async () =>
    (
      (await supabase
        .from("seo_products")
        .select(PRODUCT_COLS)
        .order("sort_order")
        .order("name")
        .then(unwrap)) as Product[]
    ).map(fixProduct),
  product: async (id: string) =>
    fixProduct(unwrap(await supabase.from("seo_products").select(PRODUCT_COLS).eq("id", id).single()) as Product),
  /** Cost per price row (only returned to people allowed to see cost). */
  costs: async () => {
    const rows = unwrap(await supabase.from("seo_product_costs").select("price_id, wholesale")) as {
      price_id: string;
      wholesale: number;
    }[];
    return new Map(rows.map((r) => [r.price_id, Number(r.wholesale)]));
  },
  orgs: (brand: string) =>
    supabase
      .from("organizations")
      .select("id, name, brand_id, market_id, website, status")
      .eq("brand_id", brand)
      .is("deleted_at", null)
      .order("name")
      .then(unwrap) as Promise<Org[]>,
  orgsByIds: (ids: string[]) =>
    ids.length
      ? (supabase
          .from("organizations")
          .select("id, name, brand_id, market_id, website, status")
          .in("id", ids)
          .then(unwrap) as Promise<Org[]>)
      : Promise.resolve([] as Org[]),
  people: async () =>
    (
      (await supabase
        .from("profiles")
        .select("id, display_name, full_name, brand_id")
        .eq("kind", "staff")
        .then(unwrap)) as {
        id: string;
        display_name: string | null;
        full_name: string;
        brand_id: string;
      }[]
    ).map((p) => ({ id: p.id, name: p.display_name || p.full_name, brand_id: p.brand_id })) as Person[],

  // ---------- estimates ----------
  estimates: async () =>
    (
      (await supabase
        .from("seo_estimates")
        .select(EST_COLS)
        .order("created_at", { ascending: false })
        .then(unwrap)) as Estimate[]
    ).map(fixItems),
  estimate: async (id: string) =>
    fixItems(unwrap(await supabase.from("seo_estimates").select(EST_COLS).eq("id", id).single()) as Estimate),
  /** Cost of each item (only for people allowed to see cost; empty otherwise). */
  itemCosts: async (itemIds: string[]) => {
    if (!itemIds.length) return new Map<string, number>();
    const rows = unwrap(
      await supabase.from("seo_estimate_item_costs").select("item_id, wholesale_price").in("item_id", itemIds),
    ) as { item_id: string; wholesale_price: number }[];
    return new Map(rows.map((r) => [r.item_id, Number(r.wholesale_price)]));
  },
  saveEstimate: async (p: {
    id?: string;
    brand_id: string;
    market_id: string | null;
    organization_id: string | null;
    name: string;
    domain: string;
    contact_name: string;
    contact_email: string;
    campaign_id: string;
    start_month: string;
    notes: string;
    items: { product_id: string; term_months: number; start_offset: number }[];
  }) => {
    const { data, error } = await supabase.rpc("seo_save_estimate", { p });
    rpcError(error);
    return data as string;
  },
  /** The client's live domains (Domains app), active first. Readable to reps in the client's market. */
  clientDomains: async (orgId: string) =>
    (
      unwrap(
        await supabase
          .from("domains")
          .select("name, status")
          .eq("organization_id", orgId)
          .is("deleted_at", null)
          .order("name"),
      ) as { name: string; status: string }[]
    )
      .toSorted((a, b) => Number(b.status === "active") - Number(a.status === "active"))
      .map((d) => d.name),
  /** reason: why it was lost (kept only with status "lost"). */
  setStatus: async (id: string, status: EstimateStatus, reason?: string) => {
    const { data, error } = await supabase.rpc("seo_set_estimate_status", {
      p_id: id,
      p_status: status,
      ...(reason ? { p_reason: reason } : {}),
    });
    rpcError(error);
    return data as string | null;
  },
  deleteEstimate: async (id: string) => rpcError((await supabase.rpc("seo_delete_estimate", { p_id: id })).error),
  addProspect: async (brand: string, market: string | null, name: string, website: string) => {
    const { data, error } = await supabase.rpc("seo_add_prospect", {
      p_brand: brand,
      p_market: market,
      p_name: name,
      p_website: website || null,
    });
    rpcError(error);
    return data as string;
  },

  // ---------- proposal ----------
  templates: () =>
    supabase
      .from("seo_proposal_templates")
      .select("id, brand_id, slide_type, label, title, body, image_path, sort_order, is_enabled")
      .order("sort_order")
      .then(unwrap) as Promise<Template[]>,
  saveTemplate: async (t: Template) => {
    const { id, ...row } = t;
    unwrap(await supabase.from("seo_proposal_templates").update(row).eq("id", id).select("id"));
  },
  slides: (estimateId: string) =>
    supabase
      .from("seo_estimate_slides")
      .select("id, estimate_id, slide_type, product_id, title, body, image_path, sort_order")
      .eq("estimate_id", estimateId)
      .order("sort_order")
      .then(unwrap) as Promise<Slide[]>,
  replaceSlides: async (estimateId: string, rows: Omit<Slide, "id" | "estimate_id">[]) => {
    unwrap(await supabase.from("seo_estimate_slides").delete().eq("estimate_id", estimateId).select("id"));
    if (rows.length)
      unwrap(
        await supabase
          .from("seo_estimate_slides")
          .insert(rows.map((r) => ({ ...r, estimate_id: estimateId })))
          .select("id"),
      );
  },
  saveSlide: async (s: Slide) => {
    const { id, title, body, image_path, sort_order } = s;
    unwrap(
      await supabase
        .from("seo_estimate_slides")
        .update({ title, body, image_path, sort_order })
        .eq("id", id)
        .select("id"),
    );
  },
  addSlide: async (estimateId: string, sort: number) =>
    unwrap(
      await supabase
        .from("seo_estimate_slides")
        .insert({ estimate_id: estimateId, slide_type: "custom", title: "New slide", body: "", sort_order: sort })
        .select("id")
        .single(),
    ) as { id: string },
  deleteSlide: async (id: string) =>
    unwrap(await supabase.from("seo_estimate_slides").delete().eq("id", id).select("id")),
  reorderSlides: async (ids: string[]) => {
    await Promise.all(
      ids.map((id, i) => supabase.from("seo_estimate_slides").update({ sort_order: i }).eq("id", id).then(unwrap)),
    );
  },

  // ---------- files ----------
  upload: async (path: string, file: File) => {
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: true });
    rpcError(error);
    return path;
  },
  signedUrl: async (path: string | null) => {
    if (!path) return null;
    const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
    return data?.signedUrl ?? null;
  },
  /** The brand's 11 proposal artwork pages (artwork/base-1.png … base-11.png), or null when not all uploaded. */
  artwork: async (brand: string): Promise<string[] | null> => {
    const { data } = await supabase.storage.from(BUCKET).list(`${brand}/artwork`, { limit: 100 });
    const names = new Set((data ?? []).map((f) => f.name));
    const want = Array.from({ length: 11 }, (_, i) => `base-${i + 1}.png`);
    if (!want.every((n) => names.has(n))) return null;
    const { data: signed } = await supabase.storage.from(BUCKET).createSignedUrls(
      want.map((n) => `${brand}/artwork/${n}`),
      3600,
    );
    const urls = (signed ?? []).map((s) => s.signedUrl);
    return urls.length === 11 && urls.every(Boolean) ? (urls as string[]) : null;
  },
  artworkNames: async (brand: string) => {
    const { data } = await supabase.storage.from(BUCKET).list(`${brand}/artwork`, { limit: 100 });
    return (data ?? []).map((f) => f.name);
  },

  // ---------- orders ----------
  orders: () =>
    supabase.from("seo_orders").select(ORDER_COLS).order("created_at", { ascending: false }).then(unwrap) as Promise<
      Order[]
    >,
  order: (id: string) =>
    supabase.from("seo_orders").select(ORDER_COLS).eq("id", id).single().then(unwrap) as Promise<Order>,
  setOrderStatus: async (id: string, status: OrderStatus) =>
    unwrap(await supabase.from("seo_orders").update({ status }).eq("id", id).select("id")),
  members: (orderId: string) =>
    supabase
      .from("seo_order_members")
      .select("id, profile_id, display_name, kind, company")
      .eq("order_id", orderId)
      .order("display_name")
      .then(unwrap) as Promise<Member[]>,
  peopleOptions: async (orderId: string) => {
    const { data, error } = await supabase.rpc("seo_order_people_options", { p_order: orderId });
    rpcError(error);
    return (data ?? []) as { id: string; display_name: string; brand_id: string }[];
  },
  addMember: async (orderId: string, profileId: string) =>
    unwrap(await supabase.from("seo_order_members").insert({ order_id: orderId, profile_id: profileId }).select("id")),
  removeMember: async (id: string) =>
    unwrap(await supabase.from("seo_order_members").delete().eq("id", id).select("id")),
  reports: (orderId: string) =>
    supabase
      .from("seo_order_reports")
      .select("id, name, report_date, url, created_at, shared_by_name")
      .eq("order_id", orderId)
      .order("report_date", { ascending: false })
      .then(unwrap) as Promise<Report[]>,
  /** Who opened which report (staff only; a client gets nothing back). */
  reportViews: async (orderId: string) =>
    (await supabase
      .from("seo_report_views")
      .select("report_id, display_name, first_opened_at")
      .eq("order_id", orderId)
      .order("first_opened_at")
      .then(unwrap)) as ReportView[],
  /** A client opened a report. Best effort: never blocks opening it. */
  reportOpened: (id: string) => {
    void supabase.rpc("seo_report_opened", { p_report: id }).then(() => undefined);
  },
  /** Every report of many projects, newest first (SEO Reports). */
  reportsFor: async (orderIds: string[]) =>
    orderIds.length
      ? ((await supabase
          .from("seo_order_reports")
          .select("id, order_id, name, report_date, url, created_at, shared_by_name")
          .in("order_id", orderIds)
          .order("report_date", { ascending: false })
          .then(unwrap)) as (Report & { order_id: string })[])
      : [],
  /** Who opened which report, for many projects (staff only; a client gets nothing back). */
  reportViewsFor: async (orderIds: string[]) =>
    orderIds.length
      ? ((await supabase
          .from("seo_report_views")
          .select("report_id, display_name, first_opened_at")
          .in("order_id", orderIds)
          .then(unwrap)) as ReportView[])
      : [],
  /** Report dates of many projects at once (the Projects list). */
  reportDates: async (orderIds: string[]) =>
    orderIds.length
      ? ((await supabase
          .from("seo_order_reports")
          .select("order_id, report_date")
          .in("order_id", orderIds)
          .then(unwrap)) as { order_id: string; report_date: string }[])
      : [],
  /** Last message time of many projects at once (the Projects list). */
  lastMessages: async (orderIds: string[]) =>
    orderIds.length
      ? ((await supabase
          .from("seo_threads")
          .select("order_id, last_activity_at")
          .in("order_id", orderIds)
          .then(unwrap)) as { order_id: string; last_activity_at: string }[])
      : [],
  addReport: async (orderId: string, r: { name: string; report_date: string; url: string }) =>
    unwrap(
      await supabase
        .from("seo_order_reports")
        .insert({ order_id: orderId, ...r })
        .select("id"),
    ),
  deleteReport: async (id: string) =>
    unwrap(await supabase.from("seo_order_reports").delete().eq("id", id).select("id")),

  // ---------- catalog ----------
  saveCampaign: async (c: Partial<Campaign> & { brand_id: string; name: string }) =>
    c.id
      ? unwrap(
          await supabase
            .from("seo_campaigns")
            .update({ name: c.name, description: c.description, is_active: c.is_active })
            .eq("id", c.id)
            .select("id"),
        )
      : unwrap(
          await supabase
            .from("seo_campaigns")
            .insert({ brand_id: c.brand_id, name: c.name, description: c.description })
            .select("id"),
        ),
  saveProduct: async (
    p: Omit<Product, "id" | "brand_id" | "seo_product_features" | "seo_product_prices" | "deleted_at"> & {
      id?: string;
    },
    features: string[],
    prices: { market_id: string | null; is_enabled: boolean; retail: number; wholesale?: number }[],
  ) => {
    const { id, ...row } = p;
    const saved = id
      ? (unwrap(await supabase.from("seo_products").update(row).eq("id", id).select("id").single()) as { id: string })
      : (unwrap(await supabase.from("seo_products").insert(row).select("id").single()) as { id: string });
    unwrap(await supabase.from("seo_product_features").delete().eq("product_id", saved.id).select("id"));
    const labels = features.map((f) => f.trim()).filter(Boolean);
    if (labels.length)
      unwrap(
        await supabase
          .from("seo_product_features")
          .insert(labels.map((label, i) => ({ product_id: saved.id, label, sort_order: i })))
          .select("id"),
      );
    for (const pr of prices) {
      const row = unwrap(
        await supabase
          .from("seo_product_prices")
          .upsert(
            { product_id: saved.id, market_id: pr.market_id, is_enabled: pr.is_enabled, retail: pr.retail },
            { onConflict: "product_id,market_id" },
          )
          .select("id")
          .single(),
      ) as { id: string };
      if (pr.wholesale !== undefined)
        unwrap(
          await supabase
            .from("seo_product_costs")
            .upsert({ price_id: row.id, wholesale: pr.wholesale })
            .select("price_id"),
        );
    }
    return saved.id;
  },
  /**
   * Prices of many products in one market (Pricing page): one upsert of the prices, then one of the costs
   * (`wholesale` only when the person may see cost).
   */
  saveMarketPrices: async (
    rows: { product_id: string; market_id: string | null; is_enabled: boolean; retail: number; wholesale?: number }[],
  ) => {
    if (!rows.length) return;
    const saved = unwrap(
      await supabase
        .from("seo_product_prices")
        .upsert(
          rows.map(({ product_id, market_id, is_enabled, retail }) => ({ product_id, market_id, is_enabled, retail })),
          { onConflict: "product_id,market_id" },
        )
        .select("id, product_id"),
    ) as { id: string; product_id: string }[];
    const costs = rows.flatMap((r) => {
      const price = saved.find((s) => s.product_id === r.product_id);
      return price && r.wholesale !== undefined ? [{ price_id: price.id, wholesale: r.wholesale }] : [];
    });
    if (costs.length) unwrap(await supabase.from("seo_product_costs").upsert(costs).select("price_id"));
  },
  setProductDeleted: async (id: string, deleted: boolean) =>
    unwrap(
      await supabase
        .from("seo_products")
        .update({ deleted_at: deleted ? new Date().toISOString() : null, is_active: !deleted })
        .eq("id", id)
        .select("id"),
    ),
};

/** EST/ORD status badges. */
export const STATUS_LABEL: Record<EstimateStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  approved: "Approved",
  lost: "Lost",
};
