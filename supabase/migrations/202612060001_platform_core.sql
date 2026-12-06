-- =============================================================================
-- WebOrbit platform core (P0)
-- Brands, markets, profiles, roles, modules, permissions, settings, audit log,
-- and the app.* helper functions every Row Level Security policy uses.
-- Conventions: docs/engineering/database.md
-- =============================================================================

create extension if not exists pgcrypto;

create schema if not exists app;
grant usage on schema app to authenticated, anon, service_role;

-- -----------------------------------------------------------------------------
-- Generic triggers
-- -----------------------------------------------------------------------------

-- Keeps created_by / updated_at / updated_by correct on every business table.
create or replace function app.touch() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    new.created_by := coalesce(new.created_by, auth.uid());
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- Brands and markets
-- -----------------------------------------------------------------------------

create table public.brands (
  id          text primary key check (id ~ '^[a-z][a-z0-9_]*$'),
  name        text not null,
  site_url    text not null,
  mail_domain text not null,
  created_at  timestamptz not null default now()
);
comment on table public.brands is 'The two companies (webstix, midwest). Every business row carries brand_id.';

create table public.markets (
  id         uuid primary key default gen_random_uuid(),
  brand_id   text not null references public.brands (id),
  name       text not null,
  country    text not null default 'US',
  timezone   text not null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (brand_id, name)
);
comment on table public.markets is 'Midwest markets (and any future WebStix ones). Staff can be limited to markets.';
create trigger markets_touch before insert or update on public.markets
  for each row execute function app.touch();

-- -----------------------------------------------------------------------------
-- Profiles (one per auth user)
-- -----------------------------------------------------------------------------

create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  kind            text not null default 'client' check (kind in ('staff', 'client')),
  brand_id        text not null default 'webstix' references public.brands (id),
  email           text not null,
  full_name       text not null default '',
  display_name    text,
  timezone        text not null default 'UTC',
  country         text,
  status          text not null default 'invited' check (status in ('invited', 'active', 'deactivated')),
  manager_id      uuid references public.profiles (id),
  organization_id uuid, -- FK to organizations is added in P1 (Clients module)
  last_seen_at    timestamptz,
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid
);
comment on column public.profiles.display_name is 'Name shown to customers. Staff emails are never shown to customers.';
create index profiles_brand_idx on public.profiles (brand_id, kind);
create index profiles_manager_idx on public.profiles (manager_id);
create trigger profiles_touch before insert or update on public.profiles
  for each row execute function app.touch();

create table public.profile_markets (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  market_id  uuid not null references public.markets (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  primary key (profile_id, market_id)
);

-- -----------------------------------------------------------------------------
-- Roles
-- -----------------------------------------------------------------------------

create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  key         text not null check (key ~ '^[a-z][a-z0-9_]*$'),
  brand_id    text not null references public.brands (id),
  area        text not null check (area in ('admin', 'portal')),
  name        text not null,
  description text,
  is_system   boolean not null default false,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (brand_id, key)
);
comment on column public.roles.area is 'admin = staff role (/admin), portal = customer role (/portal).';
create trigger roles_touch before insert or update on public.roles
  for each row execute function app.touch();

create table public.user_roles (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  role_id    uuid not null references public.roles (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  primary key (profile_id, role_id)
);
create index user_roles_role_idx on public.user_roles (role_id);

-- -----------------------------------------------------------------------------
-- Modules, permissions, settings
-- -----------------------------------------------------------------------------

create table public.modules (
  id          text primary key check (id ~ '^[a-z][a-z0-9_]*$'),
  name        text not null,
  layer       text not null check (layer in ('platform', 'core', 'operational', 'internal', 'reporting')),
  description text,
  sort        int not null default 100,
  created_at  timestamptz not null default now()
);
comment on table public.modules is 'One row per module. Rows are written by each module''s migration via app.register_module().';

create table public.module_brands (
  module_id  text not null references public.modules (id) on delete cascade,
  brand_id   text not null references public.brands (id),
  enabled    boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (module_id, brand_id)
);

create table public.permissions (
  module_id   text not null references public.modules (id) on delete cascade,
  action      text not null check (action ~ '^[a-z][a-z0-9_]*$'),
  description text,
  primary key (module_id, action)
);
comment on table public.permissions is 'Module x action. Key form in code: "<module>.<action>".';

create table public.role_permissions (
  role_id    uuid not null references public.roles (id) on delete cascade,
  module_id  text not null,
  action     text not null,
  scope      text not null default 'all' check (scope in ('own', 'team', 'market', 'all')),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  primary key (role_id, module_id, action),
  foreign key (module_id, action) references public.permissions (module_id, action) on delete cascade
);

create table public.module_settings (
  id         uuid primary key default gen_random_uuid(),
  module_id  text not null references public.modules (id) on delete cascade,
  key        text not null,
  scope_type text not null check (scope_type in ('default', 'brand', 'market')),
  brand_id   text references public.brands (id),
  market_id  uuid references public.markets (id) on delete cascade,
  value      jsonb not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (
    (scope_type = 'default' and brand_id is null and market_id is null) or
    (scope_type = 'brand'   and brand_id is not null and market_id is null) or
    (scope_type = 'market'  and market_id is not null)
  )
);
create unique index module_settings_unique on public.module_settings
  (module_id, key, scope_type, coalesce(brand_id, ''), coalesce(market_id, '00000000-0000-0000-0000-000000000000'));
create trigger module_settings_touch before insert or update on public.module_settings
  for each row execute function app.touch();

-- -----------------------------------------------------------------------------
-- Audit log
-- -----------------------------------------------------------------------------

create table public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor_id   uuid,
  brand_id   text,
  table_name text not null,
  row_id     text,
  action     text not null check (action in ('insert', 'update', 'delete')),
  old_data   jsonb,
  new_data   jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_row_idx on public.audit_log (table_name, row_id);

create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  insert into public.audit_log (actor_id, brand_id, table_name, row_id, action, old_data, new_data)
  values (
    auth.uid(),
    r ->> 'brand_id',
    tg_table_name,
    coalesce(r ->> 'id', r ->> 'profile_id', r ->> 'role_id', r ->> 'module_id'),
    lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return null;
end $$;

-- Attach app.audit() to a table: select app.enable_audit('public.markets');
create or replace function app.enable_audit(tbl regclass) returns void
language plpgsql as $$
begin
  execute format('drop trigger if exists zz_audit on %s', tbl);
  execute format('create trigger zz_audit after insert or update or delete on %s for each row execute function app.audit()', tbl);
end $$;

select app.enable_audit('public.markets');
select app.enable_audit('public.profiles');
select app.enable_audit('public.profile_markets');
select app.enable_audit('public.roles');
select app.enable_audit('public.user_roles');
select app.enable_audit('public.module_brands');
select app.enable_audit('public.role_permissions');
select app.enable_audit('public.module_settings');

-- -----------------------------------------------------------------------------
-- Helper functions used by RLS and by the app
-- All are SECURITY DEFINER with an empty search_path so policies can call them
-- without recursion, and STABLE so Postgres caches them per statement.
-- -----------------------------------------------------------------------------

-- The signed-in user's active profile row (null when deactivated/invited).
create or replace function app.me() returns public.profiles
language sql stable security definer set search_path = '' as $$
  select p.* from public.profiles p where p.id = auth.uid() and p.status = 'active'
$$;

create or replace function app.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.kind = 'staff' from public.profiles p
                   where p.id = auth.uid() and p.status = 'active'), false)
$$;

create or replace function app.my_brand() returns text
language sql stable security definer set search_path = '' as $$
  select p.brand_id from public.profiles p where p.id = auth.uid() and p.status = 'active'
$$;

create or replace function app.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    join public.profiles p on p.id = ur.profile_id
    where ur.profile_id = auth.uid() and p.status = 'active' and r.key = 'super_admin'
  )
$$;

-- Which brands' data the user may see at all.
-- WebStix staff: both brands. Midwest staff: midwest. Clients: their own brand.
create or replace function app.can_see_brand(p_brand text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p.kind = 'staff' and p.brand_id = 'webstix' then true
      else p.brand_id = p_brand
    end
    from public.profiles p where p.id = auth.uid() and p.status = 'active'
  ), false)
$$;

create or replace function app.my_markets() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select pm.market_id from public.profile_markets pm
  join public.profiles p on p.id = pm.profile_id
  where pm.profile_id = auth.uid() and p.status = 'active'
$$;

-- Setting lookup: market -> brand -> default. Returns null when unset.
create or replace function app.setting(p_module text, p_key text, p_brand text default null, p_market uuid default null)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select s.value from public.module_settings s
  where s.module_id = p_module and s.key = p_key and (
        (s.scope_type = 'market'  and p_market is not null and s.market_id = p_market)
     or (s.scope_type = 'brand'   and p_brand  is not null and s.brand_id  = p_brand)
     or  s.scope_type = 'default')
  order by case s.scope_type when 'market' then 1 when 'brand' then 2 else 3 end
  limit 1
$$;

-- Staff must have signed in with MFA (aal2) when admin.require_staff_mfa is true.
create or replace function app.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select not app.is_staff()
      or coalesce((app.setting('admin', 'require_staff_mfa', app.my_brand()))::boolean, false) = false
      or coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
$$;

-- Is a module switched on for a brand?
create or replace function app.module_enabled(p_module text, p_brand text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select mb.enabled from public.module_brands mb
                   where mb.module_id = p_module and mb.brand_id = p_brand), false)
$$;

-- The core permission check.
--   p_brand  : the brand of the row being touched (null = "anywhere I can see")
--   p_market : the market of the row (null = not market-specific)
-- Scopes: all = any row in a visible brand; market = only rows in my markets
-- (rows with no market pass); own/team = the permission is granted here and the
-- module's policy narrows to own/team rows with app.perm_scope().
create or replace function app.has_perm(p_module text, p_action text, p_brand text default null, p_market uuid default null)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me public.profiles;
begin
  select * into v_me from public.profiles where id = auth.uid() and status = 'active';
  if v_me.id is null then return false; end if;
  if not app.mfa_ok() then return false; end if;
  if p_brand is not null and not app.can_see_brand(p_brand) then return false; end if;
  -- Modules are switched on per site (the user's own brand); WebStix staff use
  -- crm.webstix.com modules even when the row belongs to Midwest.
  if not app.module_enabled(p_module, v_me.brand_id) then return false; end if;
  if app.is_super_admin() then return true; end if;

  return exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    join public.role_permissions rp on rp.role_id = ur.role_id
    where ur.profile_id = v_me.id
      and rp.module_id = p_module and rp.action = p_action
      and (rp.scope <> 'market' or p_market is null
           or p_market in (select pm.market_id from public.profile_markets pm where pm.profile_id = v_me.id))
  );
end $$;

-- Widest scope the user holds for a permission ('all' > 'market' > 'team' > 'own'), null if none.
create or replace function app.perm_scope(p_module text, p_action text) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when app.is_super_admin() then 'all'
    else (
      select rp.scope from public.user_roles ur
      join public.role_permissions rp on rp.role_id = ur.role_id
      join public.profiles p on p.id = ur.profile_id and p.status = 'active'
      where ur.profile_id = auth.uid() and rp.module_id = p_module and rp.action = p_action
      order by case rp.scope when 'all' then 1 when 'market' then 2 when 'team' then 3 else 4 end
      limit 1)
  end
$$;

-- Role ids held by the signed-in user (used by policies to avoid RLS recursion).
create or replace function app.my_role_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select ur.role_id from public.user_roles ur where ur.profile_id = auth.uid()
$$;

create or replace function app.is_super_admin_role(p_role uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.roles r where r.id = p_role and r.key = 'super_admin')
$$;

-- True when p_profile reports (directly) to the signed-in user, or is the user.
create or replace function app.is_my_team(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_profile = auth.uid()
      or exists (select 1 from public.profiles p where p.id = p_profile and p.manager_id = auth.uid())
$$;

-- -----------------------------------------------------------------------------
-- Module registration (called from each module's migration)
-- select app.register_module('tickets', 'Tickets', 'operational', array['view','reply'], 40);
-- Keeps modules/permissions in step with the module manifest (checked by npm run check:modules).
-- -----------------------------------------------------------------------------
create or replace function app.register_module(
  p_id text, p_name text, p_layer text, p_actions text[], p_sort int default 100, p_description text default null)
returns void
language plpgsql as $$
begin
  insert into public.modules (id, name, layer, sort, description)
  values (p_id, p_name, p_layer, p_sort, p_description)
  on conflict (id) do update set name = excluded.name, layer = excluded.layer,
    sort = excluded.sort, description = excluded.description;

  insert into public.permissions (module_id, action)
  select p_id, a from unnest(p_actions) a
  on conflict do nothing;

  delete from public.permissions where module_id = p_id and action <> all (p_actions);

  insert into public.module_brands (module_id, brand_id, enabled)
  select p_id, b.id, false from public.brands b
  on conflict do nothing;
end $$;

-- -----------------------------------------------------------------------------
-- New auth user -> profile. kind/brand come from app_metadata, which only the
-- service role (invite-user Edge Function) can set. Self sign-ups get an
-- 'invited' client profile with no roles, i.e. no access.
-- -----------------------------------------------------------------------------
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, kind, brand_id, full_name, display_name, timezone, status, created_by)
  values (
    new.id,
    new.email,
    coalesce(meta ->> 'kind', 'client'),
    coalesce(meta ->> 'brand_id', 'webstix'),
    coalesce(new.raw_user_meta_data ->> 'full_name', meta ->> 'full_name', ''),
    nullif(coalesce(new.raw_user_meta_data ->> 'display_name', meta ->> 'display_name', ''), ''),
    coalesce(meta ->> 'timezone', 'UTC'),
    'invited',
    nullif(meta ->> 'invited_by', '')::uuid
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- First sign-in after an invite turns 'invited' into 'active'.
create or replace function app.activate_on_sign_in() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.last_sign_in_at is distinct from old.last_sign_in_at then
    update public.profiles set status = 'active', last_seen_at = now()
    where id = new.id and status = 'invited';
  end if;
  return new;
end $$;

create trigger on_auth_user_signed_in after update of last_sign_in_at on auth.users
  for each row execute function app.activate_on_sign_in();

-- Only admins may change who someone is (kind, brand, status, manager, organization, email).
create or replace function app.protect_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if; -- service role / migrations
  if (new.kind, new.brand_id, new.status, new.manager_id, new.organization_id, new.email)
     is distinct from (old.kind, old.brand_id, old.status, old.manager_id, old.organization_id, old.email)
     and not app.has_perm('admin', 'manage_users', old.brand_id) then
    raise exception 'Only an admin can change kind, brand, status, manager, organization or email'
      using errcode = '42501';
  end if;
  return new;
end $$;

create trigger profiles_protect before update on public.profiles
  for each row execute function app.protect_profile();

-- One-time bootstrap, run by a person with database access (never from the app):
--   select app.grant_super_admin('someone@example.com');
create or replace function app.grant_super_admin(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(p_email);
  if v_id is null then raise exception 'No auth user with email %', p_email; end if;
  update public.profiles set kind = 'staff', brand_id = 'webstix', status = 'active' where id = v_id;
  insert into public.user_roles (profile_id, role_id)
  select v_id, r.id from public.roles r where r.brand_id = 'webstix' and r.key = 'super_admin'
  on conflict do nothing;
end $$;
revoke all on function app.grant_super_admin(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- whoami: everything the app needs after login, in one call.
-- -----------------------------------------------------------------------------
create or replace function app.whoami() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when p.id is null then null else jsonb_build_object(
    'id', p.id,
    'email', p.email,
    'kind', p.kind,
    'brand_id', p.brand_id,
    'status', p.status,
    'full_name', p.full_name,
    'display_name', coalesce(p.display_name, nullif(p.full_name, ''), split_part(p.email, '@', 1)),
    'timezone', p.timezone,
    'is_super_admin', app.is_super_admin(),
    'mfa_ok', app.mfa_ok(),
    'require_mfa', p.kind = 'staff' and coalesce((app.setting('admin', 'require_staff_mfa', p.brand_id))::boolean, false),
    'roles', coalesce((select jsonb_agg(jsonb_build_object('key', r.key, 'name', r.name, 'area', r.area))
                       from public.user_roles ur join public.roles r on r.id = ur.role_id
                       where ur.profile_id = p.id), '[]'::jsonb),
    'permissions', coalesce((
        select jsonb_object_agg(k, s) from (
          select rp.module_id || '.' || rp.action as k,
                 (array_agg(rp.scope order by case rp.scope when 'all' then 1 when 'market' then 2 when 'team' then 3 else 4 end))[1] as s
          from public.user_roles ur join public.role_permissions rp on rp.role_id = ur.role_id
          where ur.profile_id = p.id group by 1) x), '{}'::jsonb),
    'markets', coalesce((select jsonb_agg(pm.market_id) from public.profile_markets pm where pm.profile_id = p.id), '[]'::jsonb),
    'modules', coalesce((select jsonb_agg(mb.module_id) from public.module_brands mb
                         where mb.brand_id = p.brand_id and mb.enabled), '[]'::jsonb)
  ) end
  from (select auth.uid() as uid) u
  left join public.profiles p on p.id = u.uid
$$;

-- Expose RPCs that the app calls through PostgREST (public schema wrappers).
create or replace function public.whoami() returns jsonb
language sql stable security invoker set search_path = '' as $$ select app.whoami() $$;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.brands           enable row level security;
alter table public.markets          enable row level security;
alter table public.profiles         enable row level security;
alter table public.profile_markets  enable row level security;
alter table public.roles            enable row level security;
alter table public.user_roles       enable row level security;
alter table public.modules          enable row level security;
alter table public.module_brands    enable row level security;
alter table public.permissions      enable row level security;
alter table public.role_permissions enable row level security;
alter table public.module_settings  enable row level security;
alter table public.audit_log        enable row level security;

-- Reference data everyone signed in can read.
create policy brands_read on public.brands for select to authenticated using (true);
create policy modules_read on public.modules for select to authenticated using (true);
create policy permissions_read on public.permissions for select to authenticated using (true);
create policy module_brands_read on public.module_brands for select to authenticated using (true);

-- Markets: staff who can see the brand; changed by admin.manage_markets.
create policy markets_read on public.markets for select to authenticated
  using (app.is_staff() and app.can_see_brand(brand_id));
create policy markets_write on public.markets for all to authenticated
  using (app.has_perm('admin', 'manage_markets', brand_id))
  with check (app.has_perm('admin', 'manage_markets', brand_id));

-- Profiles: yourself; staff see colleagues in brands they can see.
create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or (app.is_staff() and app.can_see_brand(brand_id)));
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or app.has_perm('admin', 'manage_users', brand_id))
  with check (id = auth.uid() or app.has_perm('admin', 'manage_users', brand_id));

create policy profile_markets_read on public.profile_markets for select to authenticated
  using (profile_id = auth.uid() or app.has_perm('admin', 'view_users'));
create policy profile_markets_write on public.profile_markets for all to authenticated
  using (app.has_perm('admin', 'manage_users'))
  with check (app.has_perm('admin', 'manage_users'));

-- Roles: staff see roles of visible brands, everyone sees their own roles.
create policy roles_read on public.roles for select to authenticated
  using ((app.is_staff() and app.can_see_brand(brand_id))
         or id in (select app.my_role_ids()));
create policy roles_write on public.roles for all to authenticated
  using (app.has_perm('admin', 'manage_roles', brand_id) and not is_system)
  with check (app.has_perm('admin', 'manage_roles', brand_id) and not is_system);

-- User roles: only Super Admin can hand out super_admin.
create policy user_roles_read on public.user_roles for select to authenticated
  using (profile_id = auth.uid() or app.has_perm('admin', 'view_users'));
create policy user_roles_write on public.user_roles for all to authenticated
  using (app.has_perm('admin', 'manage_users')
         and (app.is_super_admin() or not app.is_super_admin_role(role_id)))
  with check (app.has_perm('admin', 'manage_users')
         and (app.is_super_admin() or not app.is_super_admin_role(role_id)));

create policy role_permissions_read on public.role_permissions for select to authenticated
  using (role_id in (select app.my_role_ids()) or app.has_perm('admin', 'manage_roles'));
create policy role_permissions_write on public.role_permissions for all to authenticated
  using (app.has_perm('admin', 'manage_roles'))
  with check (app.has_perm('admin', 'manage_roles'));

create policy module_brands_write on public.module_brands for update to authenticated
  using (app.is_super_admin()) with check (app.is_super_admin());

-- Settings: readable by signed-in users of that brand; written by <module>.manage_settings.
create policy module_settings_read on public.module_settings for select to authenticated
  using (brand_id is null or app.can_see_brand(brand_id));
create policy module_settings_write on public.module_settings for all to authenticated
  using (app.has_perm(module_id, 'manage_settings', brand_id))
  with check (app.has_perm(module_id, 'manage_settings', brand_id));

-- Audit log: read-only, admin.view_audit; rows are only written by app.audit().
create policy audit_log_read on public.audit_log for select to authenticated
  using (app.has_perm('admin', 'view_audit') and (brand_id is null or app.can_see_brand(brand_id)));

-- Table privileges: anon gets nothing; authenticated goes through RLS.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.audit_log from authenticated;
grant execute on all functions in schema app to authenticated;
revoke execute on function app.grant_super_admin(text) from authenticated;
revoke execute on function app.register_module(text, text, text, text[], int, text) from public, anon, authenticated;
revoke execute on function app.enable_audit(regclass) from public, anon, authenticated;
revoke execute on function app.handle_new_user() from public, anon, authenticated;
revoke execute on function app.activate_on_sign_in() from public, anon, authenticated;
revoke execute on all functions in schema app from anon;

-- Permission check callable from the app and Edge Functions (PostgREST exposes public.*).
create or replace function public.can(p_module text, p_action text, p_brand text default null, p_market uuid default null)
returns boolean language sql stable security invoker set search_path = '' as $$
  select app.has_perm(p_module, p_action, p_brand, p_market)
$$;
create or replace function public.is_super_admin() returns boolean
language sql stable security invoker set search_path = '' as $$ select app.is_super_admin() $$;
revoke execute on function public.can(text, text, text, uuid) from anon;
revoke execute on function public.is_super_admin() from anon;
revoke execute on function public.whoami() from anon;
