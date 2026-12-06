# Lovable app: data inventory

Status: **all questions answered 2026-12-06** (see [Decisions](#decisions-2026-12-06)).
Source: Supabase project `portal-webstix-dev` (ref `rbgyjujtfcozisafosxw`), read on 2026-12-06 with read-only
queries only. This file holds **counts and patterns only**, never row data. Proposed new model:
[p1-data-model.md](p1-data-model.md). Migration method: architecture §15.

## 1. Read this first: security problems in the old app

These were found while reading the policies. They are not migration work, but they matter **today**, wherever this
database (or the production copy of it) is live.

| #   | Problem                                                                                                                                                                                                                  | Scale                                                                   | Why it matters                                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| S1  | `logins` has a policy for the `anon` role: "Public can view logins via domain token". Its condition only checks that the domain **has** a `portal_access_token`, not that the caller **knows** it. Every domain has one. | 1,277 logins, 1,256 with a password, all readable                       | Anyone with the site's public anon key (it is in the browser bundle) can read every stored credential. |
| S2  | Same pattern on `domains`, `organizations`, `domain_services`, `services`, `form_endpoints`, `form_submissions`.                                                                                                         | 519 domains, 12,648 form submissions (website leads with personal data) | Same exposure for client and lead data.                                                                |
| S3  | `dns_wizard_submissions`: anon can SELECT **and UPDATE** any row (`using (true)`).                                                                                                                                       | 6 rows                                                                  | Anyone can change them.                                                                                |
| S4  | Passwords are stored in plain text (`logins.password`, `vendor_logins.password`, `emergency_client_passwords`).                                                                                                          | 1,256 + 2                                                               | One leak exposes every client system.                                                                  |

**Fix plan: [lovable-security-fix/](lovable-security-fix/README.md)** (agreed 2026-12-06). A closer look found the
exposure is wider than the four rows above: 30 tables are readable without logging in, several can be changed (estimate
approval, invites, questionnaires, DNS wizard), and all 122 privileged functions can be called anonymously. The plan
has a lock-down that can run today, a token check that needs one small Lovable change, and follow-up (new tokens,
password changes, function and storage audit). Steps 1-2 are tested.

## 2. The size of it

|                           | Old app                                                                                   | Architecture assumed        |
| ------------------------- | ----------------------------------------------------------------------------------------- | --------------------------- |
| Tables (public schema)    | **156** (56,426 rows), 391 policies, 127 functions, 83 triggers, 246 foreign keys         | "unplanned", a few dozen    |
| Clients (`organizations`) | 275 (WebStix 247 + 2 partners, Midwest 26 by `type`)                                      | ~300 WebStix + ~800 Midwest |
| Auth users                | 125 (97 staff roles, 28 client roles), all email + password                               | ~800 logins                 |
| Storage                   | 11 buckets, ~1,800 files, ~350 MB (most in `questionnaire-uploads`, `seo-report-uploads`) | "very few files"            |
| Edge Functions            | none visible on this project                                                              |                             |
| Cron jobs                 | `pg_cron` installed, **0 jobs**                                                           | reminders exist             |

Two things follow:

1. **Most Midwest clients are not in this database.** Only 26-40 organizations are Midwest (see §4). _Decided:_ the
   rest are **not imported**; the Midwest team adds them in WebOrbit as they onboard. Midwest prospects (§3a) are the
   clients still to come.
2. **This is a snapshot, not the live app.** The newest row in every busy table is from **2026-07-24**, there is a
   bucket named `database_export_24_07_26`, and no user signed in after 2026-08-17. _Decided:_ the live project
   cannot be read; the real import runs from a **fresh snapshot of the same kind**, taken at the switch-over. All
   import scripts are therefore written against this snapshot's structure.

The old app also does much more than P1: a day planner with time logs (~20k rows), SEO reports (~9k), website form
leads (~12.6k), projects, questionnaires, checklists, estimates/proposals, emergency support, chat and leave. The full
list with the phase each area maps to is in the [appendix](#appendix-every-table).

## 3. P1 tables in detail

### organizations (275)

- `type` enum: `direct` 247, `mwf` 26, `partner` 2. The enum also has one value per Midwest market (`mwf_la_crosse`, ...),
  **unused**; the market went into a separate free-text column `location` instead.
- `location` (text, holds market values): set on 41 rows. **14 rows are `type = direct` but have a Midwest market.**
- `partner_id` → `partner_types` (1 row): never set. Partners are recorded only through `type = partner`.
- Sparse: phone 50, website 63, address 47 of 275. `social_links` jsonb.
- No brand column; no soft delete; no `updated_by`.
- 2 duplicate-name groups (4 rows). 23 organizations have no contact; 210 have no domain linked directly.

### contacts (303)

- Always linked to an organization (FK, `on delete cascade`). Average 1.2 per org, max 7.
- Every contact has an email; **13 emails appear more than once**, 9 of them across different organizations (the same
  person working for several clients).
- 215 marked primary; 2 organizations have more than one primary.
- Portal login: `portal_access` true on 36, `portal_user_id` set on 35 (all point to real users).

### customers (7)

- name + email only, no links. Looks like an abandoned first attempt; the role list also has `customer (Legacy)`.
  Decided: kept in the legacy archive; no WebOrbit table for now.

### domains (519)

- **437 of 519 have no `organization_id`.** Of those, 190 can be placed through `domain_contacts` → contact →
  organization; **247 have no link to any client.** 425 of the 437 have stored logins, so they are real, used domains.
- `expiry_date` and `registrar` are empty on 262 (looks like a WHOIS lookup ran for about half). 39 already expired,
  38 expire in the next 90 days.
- Domain names are unique. One inactive.
- Stored DNS-host credentials (`dns_hosting_*`): columns exist, no passwords filled in.
- `portal_access_token` on every row (48+ chars, unique): the "magic link" client view. See S1/S2.
- `tracking_*`: on for 2 domains (analytics).

### domain_contacts (305)

- domain ↔ contact with `contact_type` (`primary`, `secondary`, `other`). No orphans.

### services (8) and service_categories (6)

- Catalog: SEO Reports; Custom Hosting, Hosting Service, Page Speed Optimized SSD Hosting, Wordfence (twice, monthly
  and annual); Website Care Bronze and Silver. No brand, no price.

### domain_services (59): what a client has bought

- Linked to a **domain**, not an organization. 55 one-time, 3 monthly, 1 annual; all active.
- **56 of 59 have no price**; only 4 have `next_renewal_date`; none has an end date.
- Billing enum also has `along_with_hosting` (unused).
- `website_care_subscriptions`: empty.

### logins (1,277): credentials vault

- Per domain, typed by `login_types` (12: CMS, FTP, SEO, DNS, cPanel, Payment, Shipping, Extension, Email Marketing,
  Next.js projects, SMTP2Go, Others). Plain-text `password` on 1,256. `login_domains` (39) lets one login cover
  several domains. `login_access_logs` (14) records who viewed a password.
- FTP test status columns (the old app could test FTP logins).
- _Decided:_ **not part of P1.** It becomes its own app (`vault`), built later; until then the data stays in the
  legacy archive.

### prospects (43): Midwest leads that become clients

- name, company, email, phone, address; no market, no status, **no link to the client they turn into**.
- Created mostly by Midwest staff (sales reps 25, management 8, digital team 1; admins 8, WSX managers 2). 34 of 43
  creators have markets, so a market can usually be inferred.
- Linked to `estimates` through `estimate_prospects` (25 prospects). **All 74 estimates are `brand = 'mwf'`**
  (draft 40, sent 22, approved 5, upgraded 2, test 5) and none points to an organization or contact.
- Overlap with clients: 8 company names match an organization, 10 emails match a contact: probably converted
  already, with the conversion never recorded.
- _Decided 2026-12-06:_ prospects are **not part of P1**. They are designed with the Midwest portal phase; the
  findings above are kept for that design. The old rows stay in the legacy archive.

### Identity

- `profiles` 125 (118 active, 3 inactive, 2 deleted, 2 still invited). `company` text: empty 88, "Webstix" 33,
  "Customer" 3, "Mid-West Family" 1. `department_id` → `departments` (6), `department_managers` (9).
- `user_roles` 126 (one user has two roles), text role → `roles` (8):

  | Old role                       | Users | Flags        | Proposed WebOrbit role                         |
  | ------------------------------ | ----: | ------------ | ---------------------------------------------- |
  | `sales_rep`                    |    48 | needs market | `midwest_staff` (Midwest, by market)           |
  | `user` "Employee"              |    17 | WebStix only | `employee`                                     |
  | `client` "Customer"            |    17 | customer     | `client_user` (brand from their organization)  |
  | `digital_team`                 |    14 | needs market | `midwest_staff` (decided)                      |
  | `customer` "Customer (Legacy)" |    11 | customer     | `client_user`                                  |
  | `admin`                        |    10 | WebStix only | 1 named person → `super_admin`; 9 → `employee` |
  | `management`                   |     5 | needs market | `midwest_manager`                              |
  | `manager` "WSX Manager"        |     4 | WebStix only | `manager`                                      |

- `user_markets` 89 rows over 7 market values. `role_permissions` 702 rows (role × module × action): **kept in the archive only**;
  WebOrbit's permissions are set per module in Admin.
- Auth: 125 users with password hashes, so passwords **can** be carried over (decision 13).

## 4. How WebStix vs Midwest and markets are recorded

There is no brand column anywhere. The signals are:

| Signal                                    | Where                                            | Use                                                |
| ----------------------------------------- | ------------------------------------------------ | -------------------------------------------------- |
| `organizations.type = 'mwf'`              | 26 orgs                                          | Midwest                                            |
| `organizations.location` = a market value | 41 orgs (26 Midwest + **14 direct** + 1 partner) | Midwest market; brand unclear for the 15 non-`mwf` |
| `user_markets.market_value`               | 89 rows                                          | staff markets                                      |
| `roles.is_wsx_only` / `requires_market`   | roles                                            | WebStix staff vs Midwest staff                     |
| `profiles.company`                        | 37 of 125                                        | not reliable                                       |

Markets (8): Eau Claire, La Crosse, Madison, Rockford, Springfield (MO), South Bend, SW MI, Springfield IL. Org use:
La Crosse 21, Springfield MO 10, SW MI 4, Eau Claire 4, South Bend 2. Rockford is the only value without the `mwf_`
prefix and has users but no clients.

**Proposed rule:** brand = `midwest` when `type = 'mwf'` **or** `location` is set, else `webstix`. Market = `location`.
Domains, contacts and services take brand and market from their organization. The 15 conflicting rows go in the
import's exception report. _Decided (Q3):_ they stay **unassigned for now**: WebStix, no market, flagged for review.

## 5. Draft mapping (P1 only)

**Nothing is dropped.** Every old table and column is copied as-is into a permanent, read-only `legacy`
archive schema (Super Admin only), even when nothing in WebOrbit uses it yet; later phases map from there. Old IDs
are UUIDs. **The import keeps them** as the new primary keys, so any old record can be traced without a
mapping table.

| Old                                                                            | New ([p1-data-model.md](p1-data-model.md))                        | Rules                                                                                                                                                  |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `markets`                                                                      | `markets`                                                         | label → `name`; value kept as `code`; timezone America/Chicago for all (decided)                                                                       |
| `organizations`                                                                | `organizations`                                                   | brand/market by §4; `type` → `kind` (`direct`, `partner`); trim names; flag the 2 duplicate groups                                                     |
| `contacts`                                                                     | `contacts`                                                        | brand/market from org; lower-case email; keep one primary per org (oldest); `portal_user_id` → `profile_id`                                            |
| `domains`                                                                      | `domains`                                                         | org = own `organization_id`, else via `domain_contacts` (one org only), else the **Unassigned** organization (decided); token kept in the archive only |
| `domain_contacts`                                                              | `domain_contacts`                                                 | as is                                                                                                                                                  |
| `service_categories`, `services`                                               | `service_categories`, `services`                                  | merge the two Wordfence rows into one service; catalog is WebStix's, **assignable to clients of both brands** (decided)                                |
| `domain_services`                                                              | `client_services`                                                 | org from the domain; keep `domain_id`; `one_time`/`monthly`/`annually`/`along_with_hosting` → billing cycle                                            |
| `logins`, `login_types`, `login_domains`, `vendor_logins`                      | legacy archive now; `vault` app later                             | separate app (decided); plain text never reaches WebOrbit tables                                                                                       |
| `profiles`, `user_roles`, `user_markets`, auth users                           | `profiles`, `user_roles`, `profile_markets`, auth users           | role table in §3; password hashes copied; `deleted` users kept as deactivated                                                                          |
| `prospects` (+ `estimate_prospects`)                                           | not in P1: legacy archive, designed with the Midwest portal phase |                                                                                                                                                        |
| `customers`, `partner_types`, `role_permissions`, `website_care_subscriptions` | legacy archive (kept, decided)                                    | no new table yet; nothing is dropped                                                                                                                   |

Everything outside P1 is mapped when its phase starts (appendix).

## Decisions (2026-12-06)

| #   | Question                                  | Answer                                                                                                     |
| --- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1   | Where are the other Midwest clients?      | Not imported. The Midwest team adds them in WebOrbit as they onboard; today's Midwest leads are prospects. |
| 2   | Is this a copy? Can we read the live app? | A snapshot about a month old. The live app cannot be read; the import runs on a fresh snapshot.            |
| 3   | 15 clients with conflicting Midwest marks | **Unassigned for now**: WebStix, no market, flagged `needs_review`; old values kept in the archive.        |
| 4   | `digital_team`                            | Midwest staff → `midwest_staff`.                                                                           |
| 5   | Old `admin` users                         | One named person becomes Super Admin; the other admins do not (mapped to `employee`).                      |
| 6   | Drop unused tables (`customers` etc.)?    | **No. Nothing is dropped**: everything goes into the legacy archive.                                       |
| 7   | Market time zones                         | All markets on Central time (America/Chicago) for now.                                                     |
| 8   | 247 domains without a client              | Import under one **Unassigned** organization (WebStix) to sort out later.                                  |
| 9   | Services catalog                          | WebStix only, but services can be assigned to Midwest clients too. Price list: still to come.              |
| 10  | Credentials vault in P1?                  | No. A separate app (`vault`) to be developed later.                                                        |

The Super Admin's email is not written in the repo (emails stay out of git); the import takes it as a parameter.

### Reviewing the 15 conflicting clients

Run this in the Supabase SQL editor of `portal-webstix-dev` (it only reads):

```sql
select name, type, location, city, state, website, created_at::date
from public.organizations
where location is not null and type <> 'mwf'
order by location, name;
```

For each row, say WebStix or Midwest. Rows left undecided stay in the import's exception report.

## Appendix: every table

Grouped by the WebOrbit phase that will cover it. Rows are exact counts on 2026-12-06.

### P0 Identity (users, roles) (11 tables, 1,164 rows)

| Table                           | Rows | Policies | FKs |
| ------------------------------- | ---: | -------: | --: |
| `role_permissions`              |  702 |        5 |   1 |
| `user_roles`                    |  126 |        5 |   2 |
| `profiles`                      |  125 |        6 |   3 |
| `role_notification_preferences` |   90 |        1 |   1 |
| `user_markets`                  |   89 |        1 |   1 |
| `department_managers`           |    9 |        4 |   3 |
| `markets`                       |    8 |        2 |   0 |
| `roles`                         |    8 |        2 |   0 |
| `departments`                   |    6 |        4 |   0 |
| `estimator_feature_markets`     |    1 |        2 |   2 |
| `user_email_preferences`        |    0 |        4 |   1 |

### P1 Clients (5 tables, 891 rows)

| Table             | Rows | Policies | FKs |
| ----------------- | ---: | -------: | --: |
| `domain_contacts` |  305 |        1 |   2 |
| `contacts`        |  303 |        4 |   3 |
| `organizations`   |  275 |        4 |   2 |
| `customers`       |    7 |        1 |   1 |
| `partner_types`   |    1 |        4 |   0 |

### P1 Domains & services (10 tables, 607 rows)

| Table                        | Rows | Policies | FKs |
| ---------------------------- | ---: | -------: | --: |
| `domains`                    |  519 |        5 |   2 |
| `domain_services`            |   59 |        4 |   2 |
| `services`                   |    8 |        3 |   1 |
| `dns_wizard_submissions`     |    6 |        6 |   0 |
| `service_categories`         |    6 |        2 |   0 |
| `domain_edit_request_items`  |    3 |        4 |   1 |
| `domain_edit_requests`       |    3 |        4 |   1 |
| `domain_feedback`            |    3 |        3 |   2 |
| `dns_wizard_chat_messages`   |    0 |        3 |   0 |
| `website_care_subscriptions` |    0 |        2 |   2 |

### Later: Vault app (5 tables, 1,342 rows)

| Table               |  Rows | Policies | FKs |
| ------------------- | ----: | -------: | --: |
| `logins`            | 1,277 |        3 |   2 |
| `login_domains`     |    39 |        3 |   2 |
| `login_access_logs` |    14 |        2 |   4 |
| `login_types`       |    12 |        4 |   0 |
| `vendor_logins`     |     0 |        1 |   2 |

### P2 Planner / Tasks & Time (9 tables, 19,893 rows)

| Table                     |   Rows | Policies | FKs |
| ------------------------- | -----: | -------: | --: |
| `planner_task_activity`   | 11,946 |        2 |   2 |
| `planner_task_daily_logs` |  2,921 |        2 |   2 |
| `planner_task_assignees`  |  2,489 |        3 |   1 |
| `planner_tasks`           |  2,485 |        4 |   6 |
| `late_working_sessions`   |     26 |        4 |   0 |
| `planner_task_categories` |     17 |        2 |   1 |
| `planner_task_types`      |      8 |        2 |   1 |
| `late_working_settings`   |      1 |        2 |   0 |
| `late_working_tasks`      |      0 |        1 |   1 |

### P2 Leave (9 tables, 86 rows)

| Table                           | Rows | Policies | FKs |
| ------------------------------- | ---: | -------: | --: |
| `leave_notification_recipients` |   46 |        2 |   3 |
| `leave_request_activities`      |   17 |        2 |   2 |
| `public_holidays`               |   10 |        2 |   1 |
| `leave_applications`            |    5 |        3 |   5 |
| `leave_balances`                |    3 |        2 |   2 |
| `leave_types`                   |    3 |        2 |   0 |
| `leave_guidelines_config`       |    1 |        2 |   1 |
| `public_holiday_files`          |    1 |        2 |   1 |
| `leave_department_approvers`    |    0 |        2 |   2 |

### P3 Projects (12 tables, 2,662 rows)

| Table                       |  Rows | Policies | FKs |
| --------------------------- | ----: | -------: | --: |
| `email_routing_map`         | 1,710 |        0 |   2 |
| `project_tasks`             |   298 |        2 |   4 |
| `project_task_comments`     |   238 |        4 |   2 |
| `project_task_time_logs`    |   223 |        1 |   3 |
| `project_members`           |   117 |        2 |   3 |
| `projects`                  |    41 |        2 |   4 |
| `project_template_tasks`    |    12 |        1 |   2 |
| `project_task_categories`   |     8 |        2 |   0 |
| `project_statuses`          |     5 |        2 |   0 |
| `recent_projects`           |     5 |        1 |   0 |
| `recent_project_industries` |     4 |        2 |   0 |
| `project_templates`         |     1 |        1 |   1 |

### P3 SEO (20 tables, 8,979 rows)

| Table                              |  Rows | Policies | FKs |
| ---------------------------------- | ----: | -------: | --: |
| `seo_report_views`                 | 2,084 |        2 |   1 |
| `seo_report_rankings`              | 1,830 |        3 |   2 |
| `seo_report_items`                 | 1,709 |        3 |   2 |
| `seo_report_versions`              | 1,230 |        1 |   2 |
| `seo_report_sections`              |   837 |        3 |   2 |
| `seo_report_template_items`        |   400 |        1 |   1 |
| `domain_advanced_keywords`         |   257 |        1 |   1 |
| `seo_report_template_sections`     |   165 |        1 |   1 |
| `seo_reports`                      |   130 |        3 |   4 |
| `domain_focus_keywords`            |   117 |        1 |   1 |
| `domain_seo_notification_settings` |    69 |        1 |   2 |
| `domain_advanced_keyword_ranks`    |    47 |        1 |   3 |
| `domain_advanced_custom_columns`   |    30 |        1 |   1 |
| `seo_report_templates`             |    29 |        1 |   1 |
| `seo_report_comments`              |    26 |        1 |   2 |
| `google_algorithm_updates`         |     8 |        3 |   0 |
| `domain_advanced_locations`        |     6 |        1 |   2 |
| `seo_locations`                    |     3 |        2 |   0 |
| `seo_settings`                     |     2 |        2 |   0 |
| `seo_report_feedback`              |     0 |        3 |   2 |

### P3 Questionnaires (10 tables, 679 rows)

| Table                                | Rows | Policies | FKs |
| ------------------------------------ | ---: | -------: | --: |
| `questionnaire_prompt_sections`      |  334 |        1 |   1 |
| `file_uploads`                       |  198 |        6 |   2 |
| `questionnaire_questions`            |   62 |        2 |   1 |
| `questionnaire_assignments`          |   24 |        4 |   5 |
| `questionnaire_assignment_responses` |   21 |        6 |   1 |
| `questionnaire_sections`             |   18 |        2 |   1 |
| `questionnaire_templates`            |    8 |        2 |   1 |
| `questionnaire_links`                |    7 |        1 |   2 |
| `questionnaire_responses`            |    4 |        3 |   1 |
| `prompt_settings`                    |    3 |        1 |   1 |

### P3 Checklists (9 tables, 359 rows)

| Table                      | Rows | Policies | FKs |
| -------------------------- | ---: | -------: | --: |
| `checklist_items`          |  195 |        2 |   4 |
| `checklist_template_items` |  130 |        2 |   2 |
| `checklist_categories`     |    9 |        2 |   0 |
| `checklist_assignees`      |    5 |        2 |   2 |
| `checklist_statuses`       |    5 |        2 |   0 |
| `checklist_types`          |    5 |        2 |   0 |
| `checklist_templates`      |    4 |        2 |   2 |
| `checklists`               |    4 |        4 |   5 |
| `checklist_item_comments`  |    2 |        3 |   2 |

### Later: Sales (estimates, estimator, proposals, prospects, mini audits) (32 tables, 351 rows)

| Table                          | Rows | Policies | FKs |
| ------------------------------ | ---: | -------: | --: |
| `estimates`                    |   74 |        4 |   5 |
| `prospects`                    |   43 |        2 |   0 |
| `estimate_prospects`           |   34 |        2 |   2 |
| `proposal_options`             |   28 |        2 |   3 |
| `proposal_questions`           |   24 |        2 |   2 |
| `estimator_settings`           |   21 |        1 |   0 |
| `mwf_package_features`         |   15 |        3 |   0 |
| `mini_audit_activity`          |   14 |        2 |   2 |
| `proposal_template_modules`    |   11 |        4 |   0 |
| `estimator_features`           |   10 |        1 |   0 |
| `estimate_proposals`           |    8 |        8 |   3 |
| `mini_audit_statuses`          |    8 |        2 |   0 |
| `estimate_statuses`            |    7 |        4 |   0 |
| `proposals`                    |    7 |        2 |   4 |
| `estimator_terms`              |    5 |        2 |   0 |
| `proposal_template_options`    |    5 |        1 |   1 |
| `proposal_template_questions`  |    5 |        1 |   1 |
| `estimate_notes`               |    4 |        4 |   1 |
| `mini_audit_assignees`         |    4 |        3 |   2 |
| `sales_settings`               |    4 |        2 |   1 |
| `estimator_feature_packages`   |    3 |        3 |   1 |
| `estimator_sections`           |    3 |        1 |   0 |
| `proposal_ai_responses`        |    3 |        3 |   1 |
| `proposal_conditions`          |    3 |        2 |   6 |
| `proposal_templates`           |    3 |        1 |   1 |
| `mini_audit_requests`          |    2 |        4 |   2 |
| `estimate_team_notes`          |    1 |        4 |   1 |
| `mini_audit_emails`            |    1 |        2 |   2 |
| `mini_audit_reports`           |    1 |        3 |   2 |
| `estimate_note_reminders`      |    0 |        4 |   2 |
| `proposal_template_conditions` |    0 |        1 |   5 |
| `proposal_templates_v2`        |    0 |        6 |   1 |

### Later: Website forms / leads (2 tables, 12,660 rows)

| Table              |   Rows | Policies | FKs |
| ------------------ | -----: | -------: | --: |
| `form_submissions` | 12,648 |        4 |   2 |
| `form_endpoints`   |     12 |        3 |   2 |

### Later: Emergency support (12 tables, 81 rows)

| Table                            | Rows | Policies | FKs |
| -------------------------------- | ---: | -------: | --: |
| `emergency_incident_timeline`    |   35 |        2 |   2 |
| `emergency_client_sessions`      |   10 |        1 |   3 |
| `emergency_schedule_assignments` |    9 |        2 |   3 |
| `emergency_incidents`            |    6 |        3 |   9 |
| `emergency_issue_categories`     |    5 |        2 |   1 |
| `emergency_clients`              |    4 |        1 |   1 |
| `emergency_status_actions`       |    4 |        2 |   0 |
| `emergency_schedule_categories`  |    3 |        2 |   0 |
| `emergency_client_passwords`     |    2 |        1 |   2 |
| `emergency_schedule_months`      |    1 |        2 |   0 |
| `emergency_settings`             |    1 |        2 |   0 |
| `emergency_contacts`             |    1 |        2 |   1 |

### Later: Chat (6 tables, 6 rows)

| Table                             | Rows | Policies | FKs |
| --------------------------------- | ---: | -------: | --: |
| `chat_statuses`                   |    5 |        2 |   0 |
| `chat_settings`                   |    1 |        1 |   0 |
| `chat_conversation_collaborators` |    0 |        3 |   1 |
| `chat_conversation_reads`         |    0 |        1 |   1 |
| `chat_conversations`              |    0 |        7 |   5 |
| `chat_messages`                   |    0 |        9 |   1 |

### Platform (notifications, analytics) (4 tables, 6,666 rows)

| Table                    |  Rows | Policies | FKs |
| ------------------------ | ----: | -------: | --: |
| `notifications`          | 3,564 |        4 |   1 |
| `analytics_events`       | 3,011 |        2 |   1 |
| `analytics_daily_rollup` |    86 |        2 |   1 |
| `request_daily_counters` |     5 |        1 |   0 |
