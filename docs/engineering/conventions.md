# Conventions

## Stack

React 19, TypeScript 7 (strict), Vite 8, Tailwind CSS v4, react-router 7, lucide-react icons,
Supabase (Postgres + RLS, Auth, Storage, Edge Functions). Lint: oxlint. Tests: Vitest (UI logic) and
SQL tests (database). Formatting: Prettier, 120 columns.

## Folders

| Folder                | Holds                                                                                | Rule                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `src/app/`            | Router only                                                                          | No feature code                                                                                |
| `src/platform/`       | The platform: auth, brand, module contract, permissions, settings, layout, data hook | Changes here affect every module: keep them small and documented                               |
| `src/modules/<id>/`   | One feature                                                                          | `module.ts`, `pages/`, `api.ts` (queries), nothing outside the folder except the registry line |
| `src/brands/<brand>/` | Brand config                                                                         | Only `brand.ts` (+ logo in `public/brands/`)                                                   |
| `src/components/ui/`  | Shared, brand-neutral UI kit                                                         | Used by modules; no data fetching                                                              |
| `src/lib/`            | Pure helpers (`cn`, formatting, time zones)                                          | No React state, no Supabase                                                                    |
| `supabase/`           | Migrations, SQL tests, Edge Functions, dev seed                                      | See database.md                                                                                |

A module never imports from another module. Shared needs go through the platform or through the
database (views, events).

## Naming

- Files: `kebab-case.tsx`. Components: `PascalCase`. Hooks: `useThing`.
- Module ids, table names, columns, permission actions: `lower_snake_case`.
- Permission keys in code: `"<module>.<action>"`, e.g. `"admin.manage_users"`.
- Routes: `/admin/<module>/<page>` and `/portal/<module>/<page>`.
- Imports use `@/` (maps to `src/`).

## UI

- Start from `src/components/ui` (`Card`, `CardHeader`, `Button`, `Input`, `Select`, `Segmented`, `Badge`,
  `Avatar`, `Dialog`) and `src/platform/layout/states.tsx` (`PageHeader`, `ErrorNote`, `PageSpinner`, `NoAccess`).
- Colours: `brand-*` for the brand colour (it changes per site), `ink-*` for greys. Never hex values in modules.
- Every page: `PageHeader` first, a loading state, an error state, and an empty state.
- Words shown to users are plain English. "Billable", "Overrun" etc. follow [../product/billing-terms.md](../product/billing-terms.md).

## Data access

- Read and write through the single client in `src/platform/supabase.ts`. Never create another client.
- Use `useQuery(load, deps)` and `unwrap()` from `src/platform/data/use-query.ts`. For screens people move between,
  pass `{ key }` (include the user id, e.g. `tasks:list:${me.id}:${today}`): a return visit shows the cached data at
  once and refreshes in the background. Prefetch on hover with `prefetch(key, load)`. The cache is cleared on
  sign-out. After a save that changes shared lists, invalidate them (e.g. `invalidateLookups()`).
- List columns explicitly; never `select("*")`.
- Anything needing the service role (inviting users, sending email, imports) is an Edge Function.

## Time

Store `timestamptz` (UTC). Show in the user's `timezone` from their profile. Dates-only fields use `date`.

## Commits and branches

- Small, focused commits. Message: imperative summary line (`Add tickets inbox`), body says why.
- Run `npm run check` before pushing. Run `npm run db:test` when SQL changed.
- Never commit `.env*` files, keys or personal data.
