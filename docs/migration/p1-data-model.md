# P1 Core data: proposed data model

Status: **proposal, updated with the 2026-12-06 answers, waiting for approval.** No migration or module code is written until this is approved.
Built on architecture §4 and §7, adjusted to what the old data really holds ([lovable-inventory.md](lovable-inventory.md)).

## Shape

```
brands ─┬─ markets
        │
organizations (brand, market, stage) ──┬── contacts ──── profiles (portal login, optional)
        │                       │
        ├── domains ────────────┴── domain_contacts (role on the domain)
        │      │
        └── client_services ──── services ──── service_categories
               (optional domain)    (WebStix catalog, any client)
```

Every table below has the standard columns from [database.md](../engineering/database.md#standard-columns-and-triggers)
(`id`, `brand_id`, `market_id` where it applies, `created_*`, `updated_*`), the `app.touch()` and audit triggers, and
**`deleted_at timestamptz`** for soft delete (architecture §4, decision 6). Brand and market on child rows are
**copied from the organization by a trigger**, so RLS can filter every table with the same `app.has_perm(...,
brand_id, market_id)` call and the copy can never disagree with the organization.

## Modules

| Module     | Tables                                        | Launcher tile                                |
| ---------- | --------------------------------------------- | -------------------------------------------- |
| `clients`  | organizations, contacts                       | Clients                                      |
| `services` | service_categories, services, client_services | Services (catalog + who has what + renewals) |
| `domains`  | domains, domain_contacts                      | Domains (expiry, registrar)                  |

`markets` already exists in the platform; P1 replaces the two sample markets with the 8 real ones (with a `code` column
holding the old value, for the import), all on Central time (America/Chicago).

The **Vault** (stored client logins) is a separate app built later, **not part of P1**. Its data waits in the legacy
archive until then.

## Tables

### organizations

| Column                                   | Type                           | Notes                                                                           |
| ---------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------- |
| name                                     | text not null                  | unique per brand among non-deleted rows (case-insensitive)                      |
| stage                                    | text not null default `client` | `prospect` \| `client`: a Midwest lead and the client it becomes are one record |
| converted_at                             | timestamptz                    | when the stage changed to `client`                                              |
| kind                                     | text not null                  | `direct` \| `partner` (check constraint; a list, not free text)                 |
| status                                   | text not null default `active` | `active` \| `inactive`                                                          |
| phone, website                           | text                           |                                                                                 |
| address_line1, city, region, postal_code | text                           | old `address`, `state`, `zip_code`                                              |
| country                                  | text not null default `US`     |                                                                                 |
| social_links                             | jsonb not null default `{}`    |                                                                                 |
| notes                                    | text                           | staff only                                                                      |
| brand_id, market_id                      |                                | market required when brand = midwest (check)                                    |

`profiles.organization_id` (already in the platform) gets its foreign key here: a client login belongs to one
organization.

**Prospects.** Midwest sales leads (43 today, in the old `prospects` table) are organizations at stage `prospect`,
with their person as a contact. When one signs, staff convert it: the stage flips to `client`, nothing is copied, and
its contacts, estimates (Sales app, later) and history stay attached. Lists and reminders for clients filter on
`stage = 'client'`. New Midwest clients are added here by the Midwest team as they onboard.

**Unassigned.** One WebStix organization named "Unassigned" holds the old domains that have no client (247), so they
can be moved to the right client later. Likewise the 15 organizations whose old brand marks disagree are imported
as WebStix with no market and a `needs_review` flag (a boolean column on organizations, shown as a filter in Clients)
until someone assigns them.

### contacts

| Column                          | Type                           | Notes                                                   |
| ------------------------------- | ------------------------------ | ------------------------------------------------------- |
| organization_id                 | uuid not null → organizations  |                                                         |
| first_name, last_name           | text                           |                                                         |
| email                           | text                           | stored lower-case; unique per organization              |
| phone, mobile, job_title, notes | text                           |                                                         |
| is_primary                      | boolean not null default false | **at most one per organization** (partial unique index) |
| profile_id                      | uuid → profiles                | set when the contact has a portal login                 |

The same person can be a contact at several organizations (9 such emails today): one contact row per organization.

### service_categories, services

| Column                                  | Type          | Notes                                                 |
| --------------------------------------- | ------------- | ----------------------------------------------------- |
| category: name, sort_order              |               | WebStix's catalog                                     |
| service: category_id, name, description |               | WebStix's catalog                                     |
| default_billing_cycle                   | text          | `one_time` \| `monthly` \| `annual` \| `with_hosting` |
| default_price                           | numeric(10,2) | optional                                              |
| is_active                               | boolean       |                                                       |

### client_services (old `domain_services`)

| Column               | Type                           | Notes                                   |
| -------------------- | ------------------------------ | --------------------------------------- |
| organization_id      | uuid not null → organizations  | who pays (old data only had the domain) |
| domain_id            | uuid → domains                 | optional: hosting, care plans           |
| service_id           | uuid not null → services       |                                         |
| billing_cycle        | text not null                  | as above                                |
| price                | numeric(10,2)                  |                                         |
| currency             | text not null default `USD`    |                                         |
| start_date, end_date | date                           | calendar dates, not timestamps          |
| next_renewal_on      | date                           | set from start date + cycle when empty  |
| status               | text not null default `active` | `active` \| `paused` \| `cancelled`     |
| notes                | text                           | staff only                              |

The catalog belongs to WebStix, but a service can be assigned to a client of **either brand**: `client_services`
takes its brand and market from the organization, so a Midwest client's services are visible to its market's staff.

Kept close to what an invoice needs, so invoicing (later phase) works without changing the model.

### domains

| Column                           | Type                           | Notes                                         |
| -------------------------------- | ------------------------------ | --------------------------------------------- |
| organization_id                  | uuid not null → organizations  | required (247 old domains have no client: Q8) |
| name                             | text not null                  | lower-case, unique among non-deleted rows     |
| registrar                        | text                           |                                               |
| expires_on                       | date                           |                                               |
| auto_renew                       | boolean                        | new; unknown for old rows                     |
| dns_provider                     | text                           | old `dns_hosting_company`/`provider`          |
| status                           | text not null default `active` | `active` \| `inactive` \| `transferred_out`   |
| last_renewed_at, last_checked_at | timestamptz                    |                                               |
| notes                            | text                           | staff only                                    |

Not carried into `domains` (kept in the legacy archive, nothing is lost): `portal_access_token` (clients log in
instead; this token is the S1 leak), `dns_hosting_*` (Vault app), `markup_url`, `tracking_*` (SEO/analytics phase).

### domain_contacts

`domain_id`, `contact_id`, `role` (`primary` \| `secondary` \| `other`), unique (domain, contact).

### Vault app (later, separate)

Not in P1. When it is built: its own module `vault`, secrets encrypted with Supabase Vault, revealed only through one
`security definer` function that checks a `vault.reveal` permission and logs each view. Clients never see it.

## Who sees what (RLS)

| Who             | organizations, contacts, domains, client_services | services catalog                 |
| --------------- | ------------------------------------------------- | -------------------------------- |
| WebStix staff   | both brands, by role permission; edit catalog     | read and edit, by permission     |
| Midwest staff   | Midwest, their markets                            | read (to assign to their client) |
| Midwest manager | all Midwest                                       | read                             |
| Client          | **own organization only**; no `notes`             | only the services they have      |

Prospects follow the same rules as clients (same table). Client-hidden fields (`notes`) are kept out with a
column-limited view for the portal, not by trusting the UI. Each policy gets a test in `supabase/tests/` (golden
rule 2).

## Renewal reminders

- A daily `pg_cron` job finds `client_services.next_renewal_on` and `domains.expires_on` inside the reminder window
  (module settings: e.g. 60/30/7 days, per brand) and writes one row per reminder to `renewal_reminders`
  (unique per item and window, so nothing is sent twice). Prospects are skipped.
- A staff dashboard lists what is due. Emails are queued and sent once the P3 email service exists.

## Import (dry run in P1)

The live Lovable app cannot be read, so the import works from **snapshots** like `portal-webstix-dev`: this one for the
dry runs, a fresh one at switch-over. Same scripts both times.

1. Copy every old table, unchanged, into a `legacy` schema on WebOrbit **dev** (read from the snapshot, write only to
   dev). **Nothing is dropped:** `legacy` is a permanent, read-only archive (Super Admin only), so data with no new
   home yet (Vault, Sales, chat, `customers`, ...) is kept for later phases. This replaces architecture §15's "deleted
   after sign-off".
2. Transform SQL in `supabase/import/` writes into the tables above, **keeping old UUIDs** as new ids. Midwest
   prospects are matched to existing organizations (name, contact email) before new ones are created.
3. Exception report: orphans, duplicates, brand conflicts (the 15 flagged `needs_review`), rows rejected by constraints.
4. Spot-check, fix rules, repeat.

## What approval means

Approving this model starts:

1. Migrations + RLS tests for `clients`, `services`, `domains`.
2. The three modules in `src/modules/`, following [modules.md](../engineering/modules.md).
3. The import dry run on dev, then renewal reminders.

The Vault and Sales apps come later, each with its own plan.
