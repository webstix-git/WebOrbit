# P0 Foundation

Goal (architecture §17): the platform every module plugs into. Status key: ✅ done · ⏳ waiting on access · ⬜ open.

| Item | Status | Where |
| --- | --- | --- |
| Clean app (prototype screens moved out of the build) | ✅ | [../product/prototypes.md](../product/prototypes.md) |
| Rules for agents and developers | ✅ | `CLAUDE.md`, `docs/engineering/` |
| Tooling: lint, unit tests, module check, two brand builds | ✅ | `npm run check` |
| Database: brands, markets, profiles, roles, modules, permissions, settings, audit log | ✅ | `supabase/migrations/2026120600*` |
| RLS + helpers (`app.has_perm` etc.) with tests | ✅ | `supabase/tests/001_platform_rls.sql` |
| Login, forgot/reset password, invite → set password | ✅ | `src/platform/auth/` |
| Staff MFA (TOTP), switchable per brand | ✅ | `admin.require_staff_mfa` setting |
| Redirect by role, wrong-site refusal, client never in /admin | ✅ | `src/platform/auth/landing.ts` |
| Module contract, registry, lazy routes, launcher | ✅ | `src/platform/modules/` |
| Auto-built module Settings tab | ✅ | `src/platform/settings/` |
| Staff shell (/admin) and customer shell (/portal) with staff preview | ✅ | `src/platform/layout/` |
| Home module: launcher, My profile | ✅ | `src/modules/home/` |
| Admin module: users, invite, roles & permissions, modules, markets, audit log, settings | ✅ | `src/modules/admin/` |
| Module template | ✅ | `src/modules/_template/` |
| Brand themes (WebStix red/charcoal, Midwest navy/gold with logo) | ✅ | `src/brands/` |
| CI | ✅ | `.github/workflows/ci.yml` |
| Migrations applied to dev (WebOrbit project), RLS tests green there, advisors clean | ✅ | `npm run db:push`, `npm run db:test` |
| `invite-user` Edge Function deployed (dev) and reachable from the browser | ✅ | `supabase/functions/invite-user` |
| Auth settings: invite-only, site https://weborbit-nine.vercel.app, redirects for previews + localhost | ✅ | deploy.md |
| First Super Admin (dev) | ✅ | deploy.md |
| End-to-end check on dev: login, staff → /admin, client → /portal, client blocked from /admin, Midwest user refused on WebStix site, launcher, users list, audit entry for an admin edit, settings page, staff preview banner | ✅ 15/15 (2026-12-06), both brands | Playwright run against dev; test users removed |
| Vercel projects for both sites | ⏳ Vercel access | deploy.md |
| Production project | ⬜ later | — |

## Not in P0 (by design)

Organizations/clients (P1), branded email + templates (P3), impersonating a specific customer in preview (P5),
email/job lists in Admin (P3).
