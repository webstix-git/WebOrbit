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

| Helper                                                                 | Meaning                                                                                                                                                             |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app.has_perm(module, action, brand?, market?)`                        | The core check: active user, MFA ok, can see the brand, module on for their site, holds the permission (market scope limited to their markets). Super Admin passes. |
| `app.perm_scope(module, action)`                                       | Widest scope held: `all` › `market` › `team` › `own`                                                                                                                |
| `app.is_my_team(profile_id)`                                           | The profile is the user or in an active team they lead (Admin → Teams)                                                                                              |
| `app.can_see_brand(brand)`                                             | Webstix staff: both; Midwest staff: midwest; clients: their own                                                                                                     |
| `app.my_markets()`, `app.my_role_ids()`                                | Sets for `in (...)` checks                                                                                                                                          |
| `app.is_staff()`, `app.is_super_admin()`, `app.my_brand()`, `app.me()` | About the signed-in user                                                                                                                                            |
| `app.setting(module, key, brand?, market?)`                            | Setting lookup market → brand → default                                                                                                                             |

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

Patterns added in P1 (see `202612060007`–`202612060012`):

- **Child rows copy brand/market from their organization.** A `before insert or update of organization_id, brand_id,
market_id` trigger calls `app.inherit_org_tags()`; each module adds its own `after update` trigger on
  `organizations` that re-syncs its table when the organization moves. RLS then uses the same
  `app.has_perm(module, action, brand_id, market_id)` call on every table.
- **Soft delete** (`deleted_at`): guard the column with `app.guard_soft_delete('<module>')` (needs the module's
  `delete` permission); hard `delete` is Super Admin only. The read policy must be
  `(deleted_at is null or app.has_perm('<module>','delete', brand_id, market_id)) and ...`: Postgres checks an
  UPDATE's new row against the SELECT policy, so hiding deleted rows from everyone makes "set deleted_at" fail.
  Screens filter `deleted_at is null` themselves.
- **Clients see only their organization:** `(app.is_staff() or organization_id = (select app.my_organization()))`.
  Inserts and updates also require `app.is_staff()`.
- **Pickers across modules** read a `security_invoker` view owned by the other module (`organization_options`,
  `contact_options`, `domain_options`), never its table, so RLS still applies and the module keeps its columns
  private.

### Keeping read policies fast

Staff are mostly in India and the database is in us-east-2, so every request costs about 250–300 ms before any work.
A slow policy multiplies on top of that. Rules (see `202612070013` and `202612070015`):

- **Never call a per-row function in a `select` policy on a big table.** `app.has_perm(...)` or `task_row_visible(id)`
  per row cost 0.2–2 s per query. Work out the user's part once with a scalar subquery cast to an array:
  `brand_id = any ((select app.perm_brands('tasks','read'))::text[])`. Without the cast Postgres reads it as the
  subquery form and runs it per row again.
- **Child tables** check the parent with `parent_id in (select id from public.parent)`; the parent's own policy
  applies inside, once.
- Helpers that read other RLS tables are `security definer` in `app` (no recursion). Keep the old per-row functions
  for writes and RPCs.
- Every rewrite gets an equivalence test that compares the rows each fixture user sees under the new and old rules
  (`008`, `010`).
- **Screens that need many lists get one RPC** returning `json` (`tasks_overview`, `tasks_lookups`), `security
invoker` so RLS still applies. One request instead of ten, and no 1,000-row `max_rows` cap.

Check a policy with `explain analyze` while acting as a real user (`set local role authenticated` + claims).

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
- Never disable RLS, never grant to `anon` (the login page needs nothing from the database). Supabase's default
  privileges grant `anon` access to every new table; `202612060010` revokes that platform-wide, so new tables need
  only `grant ... to authenticated`.
- Functions that bypass RLS (`security definer`) live in `app`, set `search_path = ''`, and qualify every name.
- Anything that needs the service role runs in an Edge Function, never in the browser.
