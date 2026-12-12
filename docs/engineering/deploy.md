# Environments and deployment

| Environment | Supabase                          | Sites                                                                                  |
| ----------- | --------------------------------- | -------------------------------------------------------------------------------------- |
| Local       | the dev project                   | `npm run dev` (Webstix) / `npm run dev:midwest` on localhost:5173                      |
| Dev         | WebOrbit (`bkfonflnuyfbcndzvctk`) | https://weborbit-nine.vercel.app (Vercel project webstix-projects/weborbit) + previews |
| Production  | `weborbit-prod` (later)           | crm.webstix.com, app.midwestfamilyportal.com                                           |

## Supabase

- Dev project: **WebOrbit** (`bkfonflnuyfbcndzvctk`, us-east-2), URL `https://bkfonflnuyfbcndzvctk.supabase.co`.
  The ref (not secret) is in `supabase/project-ref`; scripts read `SUPABASE_PROJECT_REF` first.
- In Claude cloud sessions the access token is a network secret injected by the proxy: run the scripts with
  `SUPABASE_ACCESS_TOKEN=proxy-injected` (any placeholder). The npm scripts set `NODE_USE_ENV_PROXY=1`.
- `scripts/db.mjs` talks to the Supabase Management API over HTTPS with a personal access token
  (`SUPABASE_ACCESS_TOKEN`), so it works from any machine, cloud agent session or CI:
  `npm run db:status | db:push | db:test | db:seed`, `npm run db:sql -- "select 1"`.
- Auth settings: email + password on, **sign-ups off** (invite only), Site URL = the site, redirect URLs
  include `/set-password`, `/reset-password` and `/sso` for every site and `http://localhost:5173`.
- Edge Functions (`invite-user`, `view-as`, `set-user-password`, `seo-invite-client`, `sso-lovable`): `npx supabase functions deploy <name> --project-ref <ref> --use-api`
  (Supabase CLI, no Docker needed). `sso-lovable` is called before anyone is signed in: deploy it with
  `--no-verify-jwt` and set the secret `WEBORBIT_SSO_SECRET` ([lovable-sso.md](../integrations/lovable-sso.md)). The CLI wants a token shaped like `sbp_…` (with the proxy, any `sbp_` + 40 hex
  placeholder) and asks for confirmation; add `--yes` once the deploy is agreed.
- Built-in Supabase email is used in dev. It only delivers to members of the Supabase project team and is
  rate-limited, so inviting other people needs custom SMTP (Resend/Postmark, P3) or adding them to the team. Branded email (Resend/Postmark) arrives in P3.

## Vercel: two projects, one repo

| Project            | Env vars                                                            | Domain                      |
| ------------------ | ------------------------------------------------------------------- | --------------------------- |
| `weborbit-webstix` | `VITE_BRAND=webstix`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | crm.webstix.com             |
| `weborbit-midwest` | `VITE_BRAND=midwest`, same Supabase vars                            | app.midwestfamilyportal.com |

Both projects also set `VITE_SITE_URL_WEBSTIX` and `VITE_SITE_URL_MIDWEST` (the two sites' addresses in that
environment), so a Super Admin's View as opens the other brand's site. Unset means "view on this site"; there is no
default, so a dev build never points at a live site.

Both use `vercel.json` (build `npm run build:site`, output `dist`, SPA rewrite).

## First Super Admin (once per environment)

1. Create yourself: Supabase dashboard → Authentication → Users → Add user (with a password), or Invite
   and choose a password on `/set-password` from the email.
2. Run: `npm run db:sql -- "select app.grant_super_admin('<your email>')"`.
3. Sign in: you land on `/admin` with every app. Invite everyone else from Admin → Users.

The email is typed at the command line only; it is never written to the repository.

## CI

`.github/workflows/ci.yml` runs `npm run check` on every push and pull request. When the repository secret
`SUPABASE_ACCESS_TOKEN` is set, pushes to `main` also run `npm run db:push` and `npm run db:test` against dev.
