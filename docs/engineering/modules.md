# Modules

WebOrbit is a **platform plus modules** (architecture §6). The platform gives every module login, roles,
brands, markets, the launcher, a settings screen, the audit log and (from P3) email. A feature is always a
module; adding one never changes the platform.

## Anatomy

```
src/modules/<id>/
  module.ts          manifest (the contract below)
  api.ts             typed Supabase queries for this module
  pages/             screens, lazy-loaded
supabase/migrations/<YYYYMMDDHHMM>_<id>_module.sql   register + tables + RLS
supabase/tests/<NNN>_<id>_rls.sql                    RLS tests
supabase/functions/<id>-<job>/                       optional Edge Functions
```

## The manifest (`module.ts`)

```ts
export default defineModule({
  id: "tickets", // = folder name = modules.id in the database
  name: "Tickets",
  description: "Support tickets for clients",
  icon: LifeBuoy, // lucide-react
  layer: "operational", // platform | core | operational | internal | reporting
  sort: 40, // launcher order
  permissions: ["view", "reply", "assign", "close", "manage_settings"],
  areas: {
    admin: {
      permission: "tickets.view",
      pages: [
        { path: "", component: Inbox, nav: { label: "Inbox" } },
        { path: ":id", component: Ticket },
      ],
    },
    portal: { permission: "tickets.view", pages: [{ path: "", component: MyTickets }] },
  },
  settings: {
    sla_hours: { type: "number", label: "First reply within (hours)", default: 24, scope: "brand" },
  },
  emails: ["tickets.reply", "tickets.closed"],
  jobs: [{ fn: "tickets-sla-check", cron: "*/15 * * * *" }],
});
```

What the platform does with it:

| Field                              | Platform does                                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `name`, `icon`, `sort`, `hideTile` | Launcher tile and the app's link in the left nav on Home, for people who hold the area permission                              |
| `pages[].nav` (`label`, `icon`)    | Inside the app the left nav shows only that app: "← All apps", the app name, then its `nav` pages (index first) and Settings   |
| `areas.admin` / `areas.portal`     | Mounts pages at `/admin/<id>/<path>` / `/portal/<id>/<path>`, lazy-loaded; checks `permission` (and a page's own `permission`) |
| `permissions`                      | Must equal the migration's `app.register_module(...)` list (`npm run check:modules`); they appear in Admin → Roles             |
| `settings`                         | Builds `/admin/<id>/settings`; values in `module_settings`, looked up market → brand → default                                 |
| `emails`, `jobs`                   | Listed in Admin (P3); jobs are scheduled Edge Functions                                                                        |

`defineModule()` refuses a manifest whose area permission is not its own, or that has settings without a
`manage_settings` permission.

## Adding a module: the 6 steps

1. **Copy the template**: `cp -r src/modules/_template src/modules/<id>`; rename `template_items` everywhere.
2. **Write the manifest**: name, icon, areas, permissions, settings, emails, jobs.
3. **Add the migration**: copy `src/modules/_template/migration.sql.example` to
   `supabase/migrations/<YYYYMMDDHHMM>_<id>_module.sql`. Register the module with exactly the manifest's actions,
   create tables with the standard columns, triggers and RLS, add tests in `supabase/tests/`.
4. **Register it**: one import + one entry in `src/platform/modules/registry.ts`.
5. **Ship**: `npm run check`, `npm run db:push` (dev), `npm run db:test`, then deploy.
6. **Switch it on and grant access**: Admin → Modules (per site), Admin → Roles (tick actions per role).
   New modules are **off** by default.

## Rules every module follows

- Owns its tables; never writes another module's tables. Reads another module's data through that module's
  views or functions (e.g. the `organization_options` view), and reacts to changes through events (P3).
- Every table: `brand_id`, `market_id` where relevant, `created_at/by`, `updated_at/by`, `app.touch()`,
  `app.enable_audit()`, RLS for select/insert/update/delete via `app.has_perm()` and `app.perm_scope()`.
- No brand strings, colours or domains in the module: use `brand` from `@/platform/brand/brand`.
- Customers see staff by `display_name` only.
- Switching a module off hides it and pauses its jobs; data stays.
- Modules are compiled into the build and switched on/off in settings. No runtime plugin loading.

## Done checklist

- [ ] `module.ts` complete; folder name = id; registered in `registry.ts`
- [ ] Migration registers exactly the manifest permissions (`npm run check:modules`)
- [ ] Every table has the standard columns, `app.touch()`, audit trigger, RLS on all four operations
- [ ] SQL tests cover: allowed role sees/edits, other brand refused, other market refused, client sees only own org
- [ ] Screens follow [ui-standards.md](ui-standards.md) (New top right, DataTable, view → Edit, `/new` pages, Combobox,
      confirm before delete, toasts)
- [ ] Pages have header, loading, error and empty states; no `select("*")`; no hex colours
- [ ] `npm run check` and `npm run db:test` pass
- [ ] `docs/engineering/p0-foundation.md` (or the phase's doc) updated
