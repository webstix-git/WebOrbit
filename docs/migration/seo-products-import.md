# SEO products import (old MWF Estimator → SEO Projects)

Script: [`scripts/import-seo-products.mjs`](../../scripts/import-seo-products.mjs); shared rules in
[`scripts/lib/import-common.mjs`](../../scripts/lib/import-common.mjs). Source: the product export from the old
Estimator (a JSON file with products, features, prices and wholesale prices per market). Target: the WebOrbit project
in `supabase/project-ref`.

```bash
node scripts/import-seo-products.mjs --file <export.json>            # dry run (rolls back)
node scripts/import-seo-products.mjs --file <export.json> --apply    # import
```

Needs `SUPABASE_ACCESS_TOKEN`. One transaction; prints counts and a check report (no prices, no names).

**The export is not committed**: it holds wholesale prices. Keep it with the other exports, outside the repo.

## What it brings

- **Products** of the old "SEO Campaign" into Midwest's "SEO Campaign", with the old ids (`legacy_id` = old id), so
  old estimates can be linked when they are imported. Deleted products come across deleted (needed by old estimates).
- **Features** of each product, same ids and order (replaced on every run).
- **Prices and costs** per market. Cost goes to `seo_product_costs` (only people with `view_cost` can read it).
- The two "Costing verification product" rows are test data and are skipped.

| Old market      | WebOrbit                               |
| --------------- | -------------------------------------- |
| Eau Claire      | Eau Claire                             |
| La Crosse       | La Crosse                              |
| Madison         | Madison                                |
| Rockford        | Rockford                               |
| South Bend      | South Bend                             |
| Springfield     | Springfield, MO                        |
| Springfield, IL | Springfield, IL                        |
| SW MI           | SW Michigan                            |
| Webstix         | WebStix catalog (no market), see below |

An unknown market name stops the run. Markets are not switched on or off by the import.

**WebStix copy** (decided 2026-12-11): the old "Webstix" prices become WebStix's own products in its "SEO Campaign"
(live products only), each with one price and cost (WebStix has no markets) and the same features. They are found
again on a re-run by `legacy_id` = `webstix:<old id>`. After import the two catalogs are separate: changing one does
not change the other.

## Re-running

Safe to re-run: it updates what exists and adds what is new, never duplicates. It **overwrites** prices, costs,
offered flags and features with the export's values, so after prices are changed in WebOrbit (Pricing page), do not
run it again with an old export.

## Result on dev (2026-12-11)

Midwest: 11 live + 5 deleted products, 8 markets priced (88 live prices, 108 with deleted products), 7 products
offered per market (Springfield, IL: 11, it also sells the four hourly packages). WebStix: 11 products, one price each.
170 features. Every price has a cost.
