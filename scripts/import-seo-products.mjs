#!/usr/bin/env node
// SEO Projects catalog import from the old MWF Estimator's product export (JSON file) into WebOrbit.
// Docs: docs/migration/seo-products-import.md.
//
//   node scripts/import-seo-products.mjs --file <export.json>           dry run (rolls back)
//   node scripts/import-seo-products.mjs --file <export.json> --apply   import
//
// Midwest: the campaign, every product (same id, deleted ones stay deleted; test rows skipped), features, the price
// and cost per market. Webstix: a copy of each live product in the Webstix campaign, priced at the old "Webstix"
// market's price. Re-runnable: updates what exists, adds what is new. One transaction; counts only.
// The export holds wholesale prices: keep it out of the repo. Needs SUPABASE_ACCESS_TOKEN.

import { readFileSync } from "node:fs";
import { connectTarget, die, flag, jsonLiteral, opt, reporter, stableId } from "./lib/import-common.mjs";

const file = opt("--file");
if (!file) die("--file <export.json> is required");
const apply = flag("--apply");
const write = connectTarget();

/** Old market name -> WebOrbit Midwest market name. "Webstix" is not a market here: it becomes the Webstix catalog. */
const MARKET = {
  "Eau Claire": "Eau Claire",
  "La Crosse": "La Crosse",
  Madison: "Madison",
  Rockford: "Rockford",
  "South Bend": "South Bend",
  Springfield: "Springfield, MO",
  "Springfield, IL": "Springfield, IL",
  "SW MI": "SW Michigan",
};
const WEBSTIX = "Webstix";
const TEST_ROW = /^costing verification product$/i;

async function main() {
  const t0 = Date.now();
  const data = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(data.products)) die("not a product export (no products list)");
  const { report, note } = reporter();

  const [campaignRows, marketRows] = await Promise.all([
    write("select id, brand_id from public.seo_campaigns where name = 'SEO Campaign'"),
    write("select id, name from public.markets where brand_id = 'midwest'"),
  ]);
  const campaignOf = Object.fromEntries(campaignRows.map((r) => [r.brand_id, r.id]));
  if (!campaignOf.midwest || !campaignOf.webstix) die("the 'SEO Campaign' rows are missing (migration not applied?)");
  const marketId = Object.fromEntries(marketRows.map((r) => [r.name, r.id]));

  const products = [];
  const features = [];
  const prices = [];
  let oldCampaign = null;
  for (const p of data.products) {
    if (TEST_ROW.test(p.name.trim())) {
      note("skipped: test products");
      continue;
    }
    oldCampaign ??= p.campaign;
    const deleted = p.status === "deleted" || !!p.deleted_at;
    const base = {
      name: p.name.trim(),
      description: p.description ?? "",
      details: p.details ?? "",
      billing_type: p.billing_type === "one_time" ? "one_time" : "monthly",
      default_term_months: Math.min(60, Math.max(1, Number(p.default_term_months) || 12)),
      subcategory: p.subcategory?.trim() || null,
      sort_order: Number(p.sort) || 0,
      created_at: p.created_at,
    };
    products.push({
      ...base,
      id: p.id,
      brand: "midwest",
      legacy_id: p.id,
      is_active: !deleted && !!p.active,
      deleted_at: deleted ? (p.deleted_at ?? new Date().toISOString()) : null,
    });
    note(deleted ? "midwest products (deleted)" : "midwest products (live)");
    const feats = (p.features ?? []).toSorted((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    feats.forEach((f, i) => features.push({ id: f.id, product_id: p.id, label: f.label.trim(), sort_order: i }));

    let webstixPrice = null;
    for (const mp of p.market_prices ?? []) {
      const oldName = mp.market?.name;
      if (oldName === WEBSTIX) {
        webstixPrice = mp;
        continue;
      }
      const name = MARKET[oldName];
      if (!name) die(`unknown market in the export: "${oldName}" (add it to MARKET)`);
      const market = marketId[name];
      if (!market) die(`market "${name}" is not in WebOrbit`);
      prices.push({
        id: mp.id,
        product_id: p.id,
        market_id: market,
        is_enabled: !!mp.enabled,
        retail: Number(mp.retail) || 0,
        wholesale: Number(mp.wholesale) || 0,
      });
      note("midwest prices");
    }

    // Webstix copy: live products only, priced at the old "Webstix" market.
    if (deleted || !webstixPrice) continue;
    const wid = stableId("seo-product", "webstix", p.id);
    products.push({
      ...base,
      id: wid,
      brand: "webstix",
      legacy_id: `webstix:${p.id}`,
      is_active: !!p.active,
      deleted_at: null,
    });
    note("webstix products");
    feats.forEach((f, i) =>
      features.push({
        id: stableId("seo-feature", "webstix", f.id),
        product_id: wid,
        label: f.label.trim(),
        sort_order: i,
      }),
    );
    prices.push({
      id: stableId("seo-price", "webstix", webstixPrice.id),
      product_id: wid,
      market_id: null,
      is_enabled: !!webstixPrice.enabled,
      retail: Number(webstixPrice.retail) || 0,
      wholesale: Number(webstixPrice.wholesale) || 0,
    });
    note("webstix prices");
  }
  const ids = products.map((p) => p.id);

  const j = jsonLiteral();
  const sql = `
begin;
update public.seo_campaigns set legacy_id = coalesce(legacy_id, ${j(oldCampaign?.id ?? null)} #>> '{}'),
  description = coalesce(nullif(description, ''), ${j(oldCampaign?.description ?? null)} #>> '{}')
where id = '${campaignOf.midwest}';
update public.seo_campaigns set description = coalesce(nullif(description, ''), ${j(oldCampaign?.description ?? null)} #>> '{}')
where id = '${campaignOf.webstix}';

insert into public.seo_products (id, campaign_id, name, description, details, billing_type, default_term_months,
  subcategory, is_active, sort_order, deleted_at, legacy_id, created_at)
select x.id, case x.brand when 'midwest' then '${campaignOf.midwest}'::uuid else '${campaignOf.webstix}'::uuid end,
  x.name, x.description, x.details, x.billing_type, x.default_term_months, x.subcategory, x.is_active, x.sort_order,
  x.deleted_at, x.legacy_id, coalesce(x.created_at, now())
from jsonb_to_recordset(${j(products)}) as x(id uuid, brand text, name text, description text, details text,
  billing_type text, default_term_months int, subcategory text, is_active boolean, sort_order int,
  deleted_at timestamptz, legacy_id text, created_at timestamptz)
on conflict (id) do update set name = excluded.name, description = excluded.description, details = excluded.details,
  billing_type = excluded.billing_type, default_term_months = excluded.default_term_months,
  subcategory = excluded.subcategory, is_active = excluded.is_active, sort_order = excluded.sort_order,
  deleted_at = excluded.deleted_at, legacy_id = excluded.legacy_id;

delete from public.seo_product_features where product_id in (select (v #>> '{}')::uuid from jsonb_array_elements(${j(ids)}) v);
insert into public.seo_product_features (id, product_id, label, sort_order)
select x.id, x.product_id, x.label, x.sort_order
from jsonb_to_recordset(${j(features)}) as x(id uuid, product_id uuid, label text, sort_order int);

insert into public.seo_product_prices (id, product_id, market_id, is_enabled, retail)
select x.id, x.product_id, x.market_id, x.is_enabled, x.retail
from jsonb_to_recordset(${j(prices)}) as x(id uuid, product_id uuid, market_id uuid, is_enabled boolean, retail numeric)
on conflict (product_id, market_id) do update set is_enabled = excluded.is_enabled, retail = excluded.retail;

insert into public.seo_product_costs (price_id, wholesale)
select pr.id, x.wholesale
from jsonb_to_recordset(${j(prices)}) as x(product_id uuid, market_id uuid, wholesale numeric)
join public.seo_product_prices pr on pr.product_id = x.product_id and pr.market_id is not distinct from x.market_id
on conflict (price_id) do update set wholesale = excluded.wholesale;

select
  (select count(*) from public.seo_products where brand_id = 'midwest' and deleted_at is null)::int as midwest_live,
  (select count(*) from public.seo_products where brand_id = 'midwest' and deleted_at is not null)::int as midwest_deleted,
  (select count(*) from public.seo_products where brand_id = 'webstix' and deleted_at is null)::int as webstix_live,
  (select count(*) from public.seo_product_features)::int as features,
  (select count(*) from public.seo_product_prices where brand_id = 'midwest')::int as midwest_prices,
  (select count(*) from public.seo_product_prices where brand_id = 'midwest' and is_enabled)::int as midwest_offered,
  (select count(*) from public.seo_product_prices where brand_id = 'webstix')::int as webstix_prices,
  (select count(*) from public.seo_product_prices pr where not exists
     (select 1 from public.seo_product_costs c where c.price_id = pr.id))::int as prices_without_cost,
  (select count(distinct market_id) from public.seo_product_prices where brand_id = 'midwest')::int as midwest_markets_priced;
${apply ? "commit;" : "rollback;"}`;
  const result = await write(sql);
  console.log(
    `import: ${apply ? "APPLIED" : "DRY RUN (rolled back)"} · SEO products · ${((Date.now() - t0) / 1000).toFixed(1)}s`,
  );
  console.log("read from the file:", report);
  console.log("in WebOrbit after the run:", result[0]);
}

main().catch((e) => die(e.message));
