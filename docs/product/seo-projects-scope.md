# SEO Projects (the MWF Estimator, rebuilt)

Module `seo_projects` (`src/modules/seo_projects/`), migration `202612100001_seo_projects_module.sql`, RLS test
`supabase/tests/012_seo_projects.sql`. Built 2026-12-10 from the Lovable "MWF Estimator" app, for both brands.
A separate **SEO Reports** app comes next.

**Flow:** estimate → proposal (PowerPoint) → approve → **project**. Approving an estimate creates the SEO project
(called "order" until 2026-12-11: the table is still `seo_orders`, numbers changed from ORD-… to PRJ-…, and old
`/admin/seo_projects/orders/…` links open the same page under `/projects/…`). The old "SEO" project type in Projects
is retired for new projects; the "SEO" task type will link a task to an SEO project.

## Who does what

| Role                         | Estimates                                                | Cost (wholesale) | Catalog / proposal templates |
| ---------------------------- | -------------------------------------------------------- | ---------------- | ---------------------------- |
| Midwest staff (Sales Rep)    | create, edit, delete, approve, **in their markets only** | no               | no                           |
| Midwest manager (Management) | the same, in their markets                               | **yes**          | no                           |
| Webstix employee             | Webstix estimates; sees **all** orders and works on them | no               | no                           |
| Webstix manager              | the same + approve, delete                               | yes              | no                           |
| Super Admin                  | everything, either company                               | yes              | **yes**                      |

Permissions are on the existing roles and can be changed in Admin → Roles (`seo_projects.view, create, edit, delete,
approve, view_cost, manage_catalog, manage_templates`).

**Webstix staff never sign in to the Midwest site.** They see Midwest orders on crm.webstix.com; Midwest staff see the
same project on app.midwestfamilyportal.com. Messages appear live on both; clients see public messages in the portal. Each site shows its own theme.

## Screens

- **Estimates** (list): search, Mine, status, market (when there is more than one). Monthly and one-time totals.
- **New estimate** (wizard): Market → Client → Campaign → Products → Investment.
  - Market is skipped when the person has one market; Webstix (no markets) never sees it; a Super Admin picks the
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
  at today's prices), Delete (confirm). Approving asks first, creates the project and **locks** the estimate.
- **Proposal**: slides from the company's templates, edit text and image, reorder, add, delete, rebuild; **Download
  .pptx** (made in the browser, cleaned so PowerPoint opens it without a repair prompt).
- **Projects** and **project** (`/admin/seo_projects/projects`): Messages, report links by month, People (Webstix, Midwest Family Support and the
  client's logins, grouped by company), investment, Active/Completed.
- **Activity**: the latest messages, comments and files across your SEO projects, grouped by project and day.
- **Campaigns & products** (catalog): products with package group, billing, features, price per market (off = not
  offered there), cost per market for people who may see cost; delete is soft and can be restored.
- **Pricing** (`manage_catalog`): one market's price list on one page: offered, price, cost and margin per product;
  copy from another market, adjust offered prices by a % (costs too, optional), Undo, Save once. Super Admin can switch
  company. Saving changes the price for new estimates only; estimates already made keep theirs.
- **Proposal settings**: the template slides per company, and the 11 artwork pages (`base-1.png` … `base-11.png`).

## Messages (Basecamp-style, rebuilt 2026-12-11)

Each SEO project has **messages**: a title, a rich-text body (bold, italic, lists, links, headings, quotes)
and attachments (up to 25 MB each). People reply with **comments**, which can also have files. Everything updates live.

- **Three companies take part**: Webstix, Midwest Family Support and the client. Bylines show name and company;
  staff are shown by display name, never by email.
- **Private (Webstix only)**: only Webstix staff see the switch. A private message, its comments and its files are
  invisible to Midwest staff and the client (not in lists, Activity or by URL). Only Webstix people can be subscribed
  to it or notified. The database enforces this (RLS and triggers), not the screen.
- **Subscribers**: on a new message you tick who is notified (all project people by default, Webstix only when
  private). The author and anyone who comments are subscribed; anyone can subscribe or unsubscribe, or add someone.
- **Unread**: a dot on messages with activity since you last opened them.
- **Edit / delete**: your own messages and comments (Super Admin can delete any).
- **Notifications**: every new message or comment writes a row per subscriber (except the author) to
  `seo_notifications`. Emails are sent from that outbox once the email service exists; nothing in this module changes then.
- Message HTML is cleaned (DOMPurify, a short list of tags) when saved and again when shown.
- Files: private bucket `seo-messages`, `<brand>/<order>/<thread>/…`, readable only by people who can see the message.

People are shown with their **profile picture** (initials when they have none) in messages, comments, subscribers
and People, on both sites and in the portal.

### Clients in the portal

Clients are **added per project** in the project's People card: pick a contact of the project's client. A contact with no
login is invited by email (Edge Function `seo-invite-client`: client login, `client_user` role, linked to the contact
and added to the project). They then see **SEO Projects** in the portal (`/portal/seo_projects`): their projects, the
latest activity, and per project **Messages** (public only; they can post and comment) and **Reports**. No prices,
estimates or investment. Removing a client from People ends their access to that project.

## Rules the database enforces

- Estimates and their lines are written only by `seo_save_estimate` (prices and costs are copied server-side; nobody
  sends a price). Status by `seo_set_estimate_status`; delete by `seo_delete_estimate`.
- Costs live in separate tables (`seo_product_costs`, `seo_estimate_item_costs`) readable only with `view_cost`.
  The old app sent wholesale prices to every rep; this one never does.
- Market reps only see their markets' estimates and projects; people added to a project can see it and its estimate.
- Names on orders (authors, people) are copied when written, because Midwest staff cannot read Webstix profiles.
- Files: private bucket `seo-proposals`, paths `<brand>/templates|artwork/…` and `<brand>/estimates/<id>/…`.
- A new market gets prices copied from the brand's highest-priced market.

## Catalog import

The old Estimator's products, features, prices and costs were imported on 2026-12-11 from its product export
([seo-products-import.md](../migration/seo-products-import.md)). The old "Webstix" market became Webstix's own catalog
(no markets); from then on the two catalogs are kept separately.

## Sales-rep flow (redesign, 2026-12-11)

Approved by Ram as a clickable prototype; built on the real catalog, nothing in the database changed shape.

- **Estimates list**: "Needs you" card (follow-ups due, an unfinished new estimate on this device with
  Resume / Discard), four status cards that filter the table, and a "Status · what is next" column.
- **New estimate** in 3 steps: Client (market and company only when there is a choice) → Products (campaign only
  when there is more than one; packages in Compare or List view, remembered per browser) → Terms. The step is in
  the URL, so browser Back works; a link to a later step lands on the first step that still needs something.
  A new estimate is kept on the device as you go (`lib/saved-draft.ts`).
- **Duplicate check**: adding a prospect that looks like an existing client (same website, or the same name
  words) asks "Use this client" or "No, it is a different business" before Next. Clients in another market
  say to check with the manager.
- **Estimate page**: one main button for the next step: Draft → "Download proposal to send" (downloads and marks
  it sent), Sent → "Client approved", Approved → "Open project", Lost → "Reopen as draft". Status changes have
  Undo on the toast. Editing a sent or lost estimate moves it back to Draft.
- **Follow-ups**: a sent estimate asks for a follow-up after 3 days (`lib/flow.ts`, from `updated_at`, which
  sending stamps). "I followed up" marks it sent again, which restarts the clock; the audit log keeps the history.
- Not yet: sending the proposal by email from the app (still Download + Mark as sent; decision with Ram).

## Not done yet

- **Import** from the old Estimator (estimates, orders, messages, templates, images): needs a database dump or
  read-only access to that Lovable project. Estimate numbers continue after the old highest.
- **Proposal artwork**: the designed layout needs the 11 artwork pages (upload in Proposal settings). Until then
  proposals use a plain layout in the company's colours. Webstix uses the plain layout until it has its own artwork.
- **Emails** (new message or comment to subscribers from the `seo_notifications` outbox, estimate approved), branded
  by the record's company: with the email service. Until then the portal invite uses Supabase's built-in email.
