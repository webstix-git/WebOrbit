# P1 Core data: status

Goal (architecture §17): clients and their contacts, services, domains, renewal reminders, and a dry run of the
Lovable import. Model: [p1-data-model.md](p1-data-model.md). Status key: ✅ done · ⏳ waiting · ⬜ open.

| Item                                                                                                                                                                          | Status                                          | Where                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------- |
| Discovery of the old Lovable data (read-only, counts and patterns only)                                                                                                       | ✅                                              | [lovable-inventory.md](lovable-inventory.md)            |
| Data model, decisions of 2026-12-06 recorded                                                                                                                                  | ✅                                              | [p1-data-model.md](p1-data-model.md)                    |
| Fix plan for the Lovable password exposure (for the app owner to run)                                                                                                         | ✅                                              | [lovable-security-fix/](lovable-security-fix/README.md) |
| 8 real Midwest markets (Central time) with import `code`                                                                                                                      | ✅                                              | `202612060007_clients_module.sql`                       |
| `clients` module: organizations, contacts, needs-review flag, soft delete                                                                                                     | ✅                                              | `src/modules/clients/`, `202612060007`                  |
| `domains` module: domains, domain contacts, expiry badge and filter                                                                                                           | ✅                                              | `src/modules/domains/`, `202612060008`                  |
| `services` module: WebStix catalog, client services, next renewal computed                                                                                                    | ✅                                              | `src/modules/services/`, `202612060009`                 |
| No `anon` access to any table, now or later (Supabase default grants revoked)                                                                                                 | ✅                                              | `202612060010`                                          |
| Soft-delete read rule, picker views, composite-FK index                                                                                                                       | ✅                                              | `202612060011`, `202612060012`                          |
| RLS tests: brand/market tags, constraints, anon, roles, Midwest market scope, client own-org, org move, module off                                                            | ✅                                              | `supabase/tests/002_core_data_rls.sql`                  |
| Migrations applied to dev, tests green, security advisors clean (only project auth settings remain)                                                                           | ✅                                              | `npm run db:push`, `npm run db:test`                    |
| Modules switched on for both brands on dev                                                                                                                                    | ✅                                              | Admin → Modules                                         |
| End-to-end on dev, both brands: launcher, client + contact, domain name cleaning, expiry filter, catalog, renewal date, Midwest market isolation, hidden buttons, soft delete | ✅ 16/16 (2026-12-06), test data removed        | Playwright run against dev                              |
| Super Admin for Kantha                                                                                                                                                        | ⏳ account to be created in the dev project     | deploy.md                                               |
| Import dry run: `legacy` archive schema, transform keeping old UUIDs, "Unassigned" org, `needs_review`, exception report                                                      | ⏳ fresh Lovable snapshot (expected 2026-12-07) | `supabase/import/` (to come)                            |
| Renewal reminders: daily `pg_cron` job, `renewal_reminders` table, staff dashboard (emails wait for P3)                                                                       | ⬜ next                                         | —                                                       |

## Not in P1 (by decision)

- **Midwest prospects** (and their estimates): designed with the Midwest portal phase. Old rows stay in `legacy`.
- **Vault** (stored client logins): a separate app, later.
- Client-facing screens for this data (portal views without staff `notes`): with the portal work.
