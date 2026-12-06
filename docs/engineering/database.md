# Database

One Supabase project per environment (`weborbit-dev`, later `weborbit-prod`). The schema lives only in
`supabase/migrations/`; nobody edits tables in the dashboard.

## Migrations

- File name `YYYYMMDDHHMM_<module>_<what>.sql` (UTC time). Sorted by name = applied order.
- **Append-only**: never edit a pushed migration; write a new one.
- Each file is applied in one transaction by `npm run db:push`, and recorded in
  `supabase_migrations.schema_migrations` (the same table the Supabase CLI uses).
- Platform reference data that every environment needs (brands, system roles, module registration) goes in
  migrations. Demo data goes in `supabase/seed.sql` (`npm run db:seed`, dev only).

## Standard columns and triggers

```sql
id         uuid primary key default gen_random_uuid(),
brand_id   text not null references public.brands (id),
market_id  uuid references public.markets (id),           -- when the data belongs to a market
...
created_at timestamptz not null default now(), created_by uuid,
updated_at timestamptz not null default now(), updated_by uuid
create trigger <t>_touch before insert or update on public.<t> for each row execute function app.touch();
select app.enable_audit('public.<t>');
```

## Security (RLS)

Every table in `public` has RLS enabled and policies for each operation. Policies call the helpers in the
`app` schema (all `security definer`, `stable`, empty `search_path`):

| Helper | Meaning |
| --- | --- |
| `app.has_perm(module, action, brand?, market?)` | The core check: active user, MFA ok, can see the brand, module on for their site, holds the permission (market scope limited to their markets). Super Admin passes. |
| `app.perm_scope(module, action)` | Widest scope held: `all` › `market` › `team` › `own` |
| `app.is_my_team(profile_id)` | The profile is the user or reports to them |
| `app.can_see_brand(brand)` | WebStix staff: both; Midwest staff: midwest; clients: their own |
| `app.my_markets()`, `app.my_role_ids()` | Sets for `in (...)` checks |
| `app.is_staff()`, `app.is_super_admin()`, `app.my_brand()`, `app.me()` | About the signed-in user |
| `app.setting(module, key, brand?, market?)` | Setting lookup market → brand → default |

Patterns:

```sql
-- read: permission + scope
using (app.has_perm('tickets','view', brand_id, market_id)
       and (app.perm_scope('tickets','view') in ('all','market')
            or (app.perm_scope('tickets','view') = 'team' and app.is_my_team(owner_id))
            or owner_id = auth.uid()))
-- customers: only their organization (P1+)
using (organization_id = (app.me()).organization_id and app.has_perm('tickets','view', brand_id))
```

Policy rules (checked by the Supabase advisors; run them after every migration):

- **One policy per operation.** A `select` policy plus separate `insert`/`update`/`delete` policies; never
  `for all` (it adds a second SELECT policy). `app.policy_write(table, check)` creates the three write policies.
- Write `(select auth.uid())`, not `auth.uid()`, so it runs once per query, not once per row.
- Index every foreign key.
- Avoid policies that query another RLS table directly (it can recurse); use an `app.*` helper instead.

Advisors: `curl https://api.supabase.com/v1/projects/<ref>/advisors/security` (and `/performance`) with the access
token. Security must be empty; performance may only show INFO items.

## Tests

`supabase/tests/NNN_<name>.sql`: one transaction that ends in `rollback`, so it leaves nothing behind.
Create users in `auth.users` (the profile trigger runs), then act as them:

```sql
set local role authenticated;
set local request.jwt.claims = '{"sub":"<uuid>","aal":"aal1"}';
do $$ begin assert (select count(*) from public.profiles) = 1, 'FAIL: client sees only self'; end $$;
reset role;
```

End with `select '... PASSED'`. `npm run db:test` runs every file against the dev project.

## Rules

- Never `select("*")` from the app; list columns.
- Never disable RLS, never grant to `anon` (the login page needs nothing from the database).
- Functions that bypass RLS (`security definer`) live in `app`, set `search_path = ''`, and qualify every name.
- Anything that needs the service role runs in an Edge Function, never in the browser.
