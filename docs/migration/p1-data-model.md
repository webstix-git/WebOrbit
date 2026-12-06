# P1 Core data: proposed data model

Status: **proposal, waiting for approval.** No migration or module code is written until this is approved.
Built on architecture §4 and §7, adjusted to what the old data really holds ([lovable-inventory.md](lovable-inventory.md)).

## Shape

```
brands ─┬─ markets
        │
organizations (brand, market) ──┬── contacts ──── profiles (portal login, optional)
        │                       │
        ├── domains ────────────┴── domain_contacts (role on the domain)
        │      │
        │      └── credentials (P1b, encrypted)
        │
        └── client_services ──── services ──── service_categories
               (optional domain)    (catalog per brand)
```

Every table below has the standard columns from [database.md](../engineering/database.md#standard-columns-and-triggers)
(`id`, `brand_id`, `market_id` where it applies, `created_*`, `updated_*`), the `app.touch()` and audit triggers, and
**`deleted_at timestamptz`** for soft delete (architecture §4, decision 6). Brand and market on child rows are
**copied from the organization by a trigger**, so RLS can filter every table with the same `app.has_perm(...,
brand_id, market_id)` call and the copy can never disagree with the organization.

## Modules

| Module        | Tables                                        | Launcher tile                                |
| ------------- | --------------------------------------------- | -------------------------------------------- |
| `clients`     | organizations, contacts                       | Clients                                      |
| `services`    | service_categories, services, client_services | Services (catalog + who has what + renewals) |
| `domains`     | domains, domain_contacts                      | Domains (expiry, registrar)                  |
| `vault` (P1b) | credentials, credential_access_log            | Vault                                        |

`markets` already exists in the platform; P1 replaces the two sample markets with the 8 real ones (with a `code` column
holding the old value, for the import).

## Tables

### organizations

| Column                                   | Type                           | Notes                                                           |
| ---------------------------------------- | ------------------------------ | --------------------------------------------------------------- |
| name                                     | text not null                  | unique per brand among non-deleted rows (case-insensitive)      |
| kind                                     | text not null                  | `direct` \| `partner` (check constraint; a list, not free text) |
| status                                   | text not null default `active` | `active` \| `inactive`                                          |
| phone, website                           | text                           |                                                                 |
| address_line1, city, region, postal_code | text                           | old `address`, `state`, `zip_code`                              |
| country                                  | text not null default `US`     |                                                                 |
| social_links                             | jsonb not null default `{}`    |                                                                 |
| notes                                    | text                           | staff only                                                      |
| brand_id, market_id                      |                                | market required when brand = midwest (check)                    |

`profiles.organization_id` (already in the platform) gets its foreign key here: a client login belongs to one
organization.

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
| category: name, sort_order              |               | per brand                                             |
| service: category_id, name, description |               | per brand                                             |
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

Dropped: `portal_access_token` (clients log in instead; this token is the S1 leak), `dns_hosting_username/password`
(go to the vault), `markup_url`, `tracking_*` (SEO/analytics phase).

### domain_contacts

`domain_id`, `contact_id`, `role` (`primary` \| `secondary` \| `other`), unique (domain, contact).

### credentials (P1b, if Q10 says yes)

- `organization_id`, optional `domain_id`, `type` (the 12 old login types as a list), `label`, `url`, `username`,
  **`secret` encrypted** with Supabase Vault (`pgsodium`), never in plain text and never selected by the list screens.
- Revealing a password goes through one `security definer` function that checks permission and writes to
  `credential_access_log` (who, when, which).
- Clients never see credentials unless a later decision says so.

## Who sees what (RLS)

| Who             | organizations, contacts, domains, client_services | services catalog       | credentials                    |
| --------------- | ------------------------------------------------- | ---------------------- | ------------------------------ |
| WebStix staff   | both brands, by role permission                   | read                   | `vault.reveal` permission only |
| Midwest staff   | Midwest, their markets                            | read (Midwest catalog) | none by default                |
| Midwest manager | all Midwest                                       | read                   | none by default                |
| Client          | **own organization only**; no `notes`             | the services they have | none                           |

Client-hidden fields (`notes`) are kept out with a column-limited view for the portal, not by trusting the UI.
Each policy gets a test in `supabase/tests/` (golden rule 2).

## Renewal reminders

- A daily `pg_cron` job finds `client_services.next_renewal_on` and `domains.expires_on` inside the reminder window
  (module settings: e.g. 60/30/7 days, per brand) and writes one row per reminder to `renewal_reminders`
  (unique per item and window, so nothing is sent twice).
- A staff dashboard lists what is due. Emails are queued and sent once the P3 email service exists.

## Import (dry run in P1)

1. Copy the old tables into a `legacy` schema on WebOrbit **dev** (read from the old project, write only to dev).
2. Transform SQL in `supabase/import/` writes into the tables above, **keeping old UUIDs** as new ids.
3. Exception report: orphans, duplicates, brand conflicts, domains without a client, rows rejected by constraints.
4. Spot-check, fix rules, repeat. The `legacy` schema is dropped after sign-off.

## What approval means

Approving this model (with answers to the inventory's open questions) starts:

1. Migrations + RLS tests for `clients`, `services`, `domains`.
2. The three modules in `src/modules/`, following [modules.md](../engineering/modules.md).
3. The import dry run on dev, then renewal reminders.
4. P1b vault, if wanted.
