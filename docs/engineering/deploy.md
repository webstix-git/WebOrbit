# Environments and deployment

| Environment | Supabase | Sites |
| --- | --- | --- |
| Local | the dev project | `npm run dev` (WebStix) / `npm run dev:midwest` on localhost:5173 |
| Dev | `weborbit-dev` | Vercel preview deployments |
| Production | `weborbit-prod` (later) | crm.webstix.com, midwestportal.com |

## Supabase

- The project ref (not secret) is in `supabase/project-ref`. Scripts read `SUPABASE_PROJECT_REF` first.
- `scripts/db.mjs` talks to the Supabase Management API over HTTPS with a personal access token
  (`SUPABASE_ACCESS_TOKEN`), so it works from any machine, cloud agent session or CI:
  `npm run db:status | db:push | db:test | db:seed`, `npm run db:sql -- "select 1"`.
- Auth settings: email + password on, **sign-ups off** (invite only), Site URL = the site, redirect URLs
  include `/set-password` and `/reset-password` for every site and `http://localhost:5173`.
- Edge Functions: `supabase functions deploy invite-user --project-ref <ref>` (Supabase CLI, uses the same token).
- Built-in Supabase email is used in dev. Branded email (Resend/Postmark) arrives in P3.

## Vercel: two projects, one repo

| Project | Env vars | Domain |
| --- | --- | --- |
| `weborbit-webstix` | `VITE_BRAND=webstix`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | crm.webstix.com |
| `weborbit-midwest` | `VITE_BRAND=midwest`, same Supabase vars | midwestportal.com |

Both use `vercel.json` (build `npm run build:site`, output `dist`, SPA rewrite).

## First Super Admin (once per environment)

1. Invite yourself: Supabase dashboard → Authentication → Users → Invite (or ask the agent to do it).
2. Open the invite email, choose a password on `/set-password`.
3. Run: `npm run db:sql -- "select app.grant_super_admin('<your email>')"`.
4. Sign in again: you land on `/admin` with every app. Invite everyone else from Admin → Users.

The email is typed at the command line only; it is never written to the repository.

## CI

`.github/workflows/ci.yml` runs `npm run check` on every push and pull request. When the repository secret
`SUPABASE_ACCESS_TOKEN` is set, pushes to `main` also run `npm run db:push` and `npm run db:test` against dev.
