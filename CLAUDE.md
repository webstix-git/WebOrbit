# WebOrbit: instructions for agents and developers

WebOrbit is the internal + customer portal for Webstix and Midwest Family Support.
One React codebase, two sites (crm.webstix.com, app.midwestfamilyportal.com), each with `/admin`
(staff) and `/portal` (customers), on one Supabase project per environment.

**Read before changing anything:** [docs/engineering/README.md](docs/engineering/README.md).
Architecture (approved, v1.4): [docs/architecture/weborbit-architecture-v1.html](docs/architecture/weborbit-architecture-v1.html).

## Commands

| What                             | Command                                                       |
| -------------------------------- | ------------------------------------------------------------- |
| Run locally (Webstix / Midwest)  | `npm run dev` / `npm run dev:midwest`                         |
| Everything CI runs               | `npm run check` (lint, module check, unit tests, both builds) |
| Database: pending / apply / test | `npm run db:status` / `npm run db:push` / `npm run db:test`   |

## Golden rules (do not break these)

1. **Every feature is a module** in `src/modules/<id>/` with a `module.ts` manifest, registered once in
   `src/platform/modules/registry.ts`. Never add feature code to `src/platform/`. Start from `src/modules/_template/`.
   Guide: [modules.md](docs/engineering/modules.md).
2. **The database is the security.** Every table has RLS using `app.has_perm()`; the UI checks (`can()`, `<Can>`)
   only decide what to show. Every new policy gets a test in `supabase/tests/`. [database.md](docs/engineering/database.md).
3. **Migrations are append-only.** Never edit a migration that has been pushed; add a new one.
   Name: `YYYYMMDDHHMM_<module>_<what>.sql`. Apply with `npm run db:push`, never by hand in the dashboard.
4. **Every business row carries `brand_id`** (and `market_id` where it applies) plus `created_at/by`, `updated_at/by`,
   and has the `app.touch()` and audit triggers.
5. **No brand hard-coding.** Names, logos, colours and domains come from `src/brands/<brand>/brand.ts`
   (`brand-*` Tailwind classes follow the brand). [brands.md](docs/engineering/brands.md).
6. **No secrets in the repo or the browser.** Only `VITE_SUPABASE_URL` and the anon key reach the client.
   Service-role work happens in Edge Functions (`supabase/functions/`).
7. **Staff emails are never shown to customers**: show `display_name`.
8. **Store times in UTC** (`timestamptz`), show them in the user's `timezone`.
9. **Screens follow [ui-standards.md](docs/engineering/ui-standards.md)**: New button top right, lists are a `DataTable`,
   records open read-only with Edit, new records are pages (not pop-ups), searchable `Combobox` instead of `<select>`,
   `Tabs`/`RadioGroup`/`Switch`, `useConfirm()` before any delete, `useToast()` for messages (top, 6 s). Use the UI kit in
   `src/components/ui/` and `PageHeader`/`RecordHeader` from `src/platform/layout/`. Never `select("*")`; list columns.
10. Before saying work is done: `npm run check` passes, `npm run db:test` passes (if SQL changed), and the module
    checklist in [modules.md](docs/engineering/modules.md#done-checklist) is ticked.

## Where things are

```
src/app/            router (App.tsx)
src/platform/       auth, brand, modules (contract + registry), permissions, settings, layout, data
src/modules/        home/, admin/, _template/ (copy me)
src/brands/         webstix/, midwest/ brand configs
src/components/ui/  shared UI kit
supabase/           migrations/, tests/, functions/, seed.sql, project-ref
scripts/            db.mjs (Supabase over HTTPS), check-modules.mjs
docs/engineering/   rules and how-tos (start at README.md)
```

The original screen prototypes (Task Details, Weekly Report) are not in the build. They live as a shareable
artifact and in git history (see [docs/product/prototypes.md](docs/product/prototypes.md)).
