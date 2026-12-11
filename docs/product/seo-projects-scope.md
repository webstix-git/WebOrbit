# SEO Projects (the MWF Estimator, rebuilt)

Module `seo_projects` (`src/modules/seo_projects/`), migration `202612100001_seo_projects_module.sql`, RLS test
`supabase/tests/012_seo_projects.sql`. Built 2026-12-10 from the Lovable "MWF Estimator" app, for both brands.
A separate **SEO Reports** app comes next.

**Flow:** estimate → proposal (PowerPoint) → approve → **order**. The approved order _is_ the SEO project (the old
"SEO" project type in Projects is retired for new projects; the "SEO" task type will link a task to an order).

## Who does what

| Role                         | Estimates                                                | Cost (wholesale) | Catalog / proposal templates |
| ---------------------------- | -------------------------------------------------------- | ---------------- | ---------------------------- |
| Midwest staff (Sales Rep)    | create, edit, delete, approve, **in their markets only** | no               | no                           |
| Midwest manager (Management) | the same, in their markets                               | **yes**          | no                           |
| WebStix employee             | WebStix estimates; sees **all** orders and works on them | no               | no                           |
| WebStix manager              | the same + approve, delete                               | yes              | no                           |
| Super Admin                  | everything, either company                               | yes              | **yes**                      |

Permissions are on the existing roles and can be changed in Admin → Roles (`seo_projects.view, create, edit, delete,
approve, view_cost, manage_catalog, manage_templates`).

**WebStix staff never sign in to the Midwest site.** They see Midwest orders on crm.webstix.com; Midwest staff see the
same order on midwestportal.com. Messages appear live on both. Each site shows its own theme.

## Screens

- **Estimates** (list): search, Mine, status, market (when there is more than one). Monthly and one-time totals.
- **New estimate** (wizard): Market → Client → Campaign → Products → Investment.
  - Market is skipped when the person has one market; WebStix (no markets) never sees it; a Super Admin picks the
    company first.
  - Client: an existing client in that market, a **new prospect** (added to Clients with status "prospect"), or no
    client (a name only).
  - Picking a client shows a **Domain** field, filled from the client's domain in the Domains app (active first; other
    domains offered under the field), else the client's website, else empty. The rep can change or clear it; a pasted
    URL is cut to the bare domain. It is stored on the estimate (later changes to the client don't change it) and
    printed on the proposal.
  - Products: per-market prices; a "package group" is one-of (picking another package keeps term and start);
    "See features" compares the packages.
  - Investment: start month, months per product (1–60), start month per product, sticky summary (cost and margin only
    for people allowed to see cost).
- **Estimate**: details, status (Draft / Sent / Lost / Approve), investment and monthly schedule, Duplicate (re-priced
  at today's prices), Delete (confirm). Approving asks first, creates the order and **locks** the estimate.
- **Proposal**: slides from the company's templates, edit text and image, reorder, add, delete, rebuild; **Download
  .pptx** (made in the browser, cleaned so PowerPoint opens it without a repair prompt).
- **Orders** and **order**: messages by month (live; delete your own), report links by month, people from either
  company, investment, Active/Completed.
- **Campaigns & products** (catalog): products with package group, billing, features, price per market (off = not
  offered there), cost per market for people who may see cost; delete is soft and can be restored.
- **Pricing** (`manage_catalog`): one market's price list on one page: offered, price, cost and margin per product;
  copy from another market, adjust offered prices by a % (costs too, optional), Undo, Save once. Super Admin can switch
  company. Saving changes the price for new estimates only; estimates already made keep theirs.
- **Proposal settings**: the template slides per company, and the 11 artwork pages (`base-1.png` … `base-11.png`).

## Rules the database enforces

- Estimates and their lines are written only by `seo_save_estimate` (prices and costs are copied server-side; nobody
  sends a price). Status by `seo_set_estimate_status`; delete by `seo_delete_estimate`.
- Costs live in separate tables (`seo_product_costs`, `seo_estimate_item_costs`) readable only with `view_cost`.
  The old app sent wholesale prices to every rep; this one never does.
- Market reps only see their markets' estimates and orders; people added to an order can see it and its estimate.
- Names on orders (authors, people) are copied when written, because Midwest staff cannot read WebStix profiles.
- Files: private bucket `seo-proposals`, paths `<brand>/templates|artwork/…` and `<brand>/estimates/<id>/…`.
- A new market gets prices copied from the brand's highest-priced market.

## Catalog import

The old Estimator's products, features, prices and costs were imported on 2026-12-11 from its product export
([seo-products-import.md](../migration/seo-products-import.md)). The old "Webstix" market became WebStix's own catalog
(no markets); from then on the two catalogs are kept separately.

## Not done yet

- **Import** from the old Estimator (estimates, orders, messages, templates, images): needs a database dump or
  read-only access to that Lovable project. Estimate numbers continue after the old highest.
- **Proposal artwork**: the designed layout needs the 11 artwork pages (upload in Proposal settings). Until then
  proposals use a plain layout in the company's colours. WebStix uses the plain layout until it has its own artwork.
- **Emails** (new message, estimate approved), branded by the record's company: with the email service.
