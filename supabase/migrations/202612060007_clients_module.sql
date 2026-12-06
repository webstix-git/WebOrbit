-- Module: clients (organizations + contacts). Manifest: src/modules/clients/module.ts
-- Model: docs/migration/p1-data-model.md
select app.register_module('clients', 'Clients', 'core',
  array['view', 'create', 'edit', 'delete'], 10, 'Client organizations and their contacts');

-- -----------------------------------------------------------------------------
-- Markets: real Midwest markets (reference data, every environment). `code` holds
-- the old Lovable value so the import can match it.
-- -----------------------------------------------------------------------------
alter table public.markets add column code text unique check (code ~ '^[a-z][a-z0-9_]*$');
alter table public.markets add constraint markets_id_brand_key unique (id, brand_id);
insert into public.markets (brand_id, name, code, country, timezone) values
  ('midwest', 'Eau Claire',      'mwf_eau_claire',     'US', 'America/Chicago'),
  ('midwest', 'La Crosse',       'mwf_la_crosse',      'US', 'America/Chicago'),
  ('midwest', 'Madison',         'mwf_madison_wi',     'US', 'America/Chicago'),
  ('midwest', 'Rockford',        'rockford_il',        'US', 'America/Chicago'),
  ('midwest', 'Springfield, MO', 'mwf_springfield_mo', 'US', 'America/Chicago'),
  ('midwest', 'South Bend',      'mwf_south_bend_in',  'US', 'America/Chicago'),
  ('midwest', 'SW Michigan',     'mwf_southwest_mi',   'US', 'America/Chicago'),
  ('midwest', 'Springfield, IL', 'mwf_springfield_il', 'US', 'America/Chicago')
on conflict (brand_id, name) do update set code = excluded.code;

-- -----------------------------------------------------------------------------
-- organizations
-- -----------------------------------------------------------------------------
create table public.organizations (
  id            uuid primary key default gen_random_uuid(),
  brand_id      text not null references public.brands (id),
  market_id     uuid,
  name          text not null check (length(trim(name)) > 0),
  kind          text not null default 'direct' check (kind in ('direct', 'partner')),
  status        text not null default 'active' check (status in ('active', 'inactive')),
  needs_review  boolean not null default false,
  phone         text,
  website       text,
  address_line1 text,
  city          text,
  region        text,
  postal_code   text,
  country       text not null default 'US',
  social_links  jsonb not null default '{}'::jsonb,
  notes         text,
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  created_by    uuid,
  updated_at    timestamptz not null default now(),
  updated_by    uuid,
  -- the market must belong to the same brand
  foreign key (market_id, brand_id) references public.markets (id, brand_id),
  -- Midwest clients always have a market, unless flagged for review (import)
  constraint organizations_midwest_market check (brand_id <> 'midwest' or market_id is not null or needs_review)
);
comment on table public.organizations is 'Client companies of both brands. Soft delete: deleted_at.';
comment on column public.organizations.needs_review is 'Imported with unclear brand/market; someone must assign it.';
comment on column public.organizations.notes is 'Staff only: never shown in the customer portal.';
create unique index organizations_name_key on public.organizations (brand_id, lower(trim(name))) where deleted_at is null;
create index organizations_brand_idx on public.organizations (brand_id, market_id);
create index organizations_market_idx on public.organizations (market_id);
create trigger organizations_touch before insert or update on public.organizations
  for each row execute function app.touch();
select app.enable_audit('public.organizations');

-- The profile's organization (client logins belong to one organization).
alter table public.profiles
  add constraint profiles_organization_fk foreign key (organization_id) references public.organizations (id) on delete set null;
create index if not exists profiles_organization_idx on public.profiles (organization_id);

create or replace function app.my_organization() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.organization_id from public.profiles p where p.id = auth.uid() and p.status = 'active'
$$;

-- Tables of other modules that belong to an organization copy its brand and market with this
-- trigger function, so their RLS can filter on their own brand_id/market_id (golden rule 4).
create or replace function app.inherit_org_tags() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select o.brand_id, o.market_id into new.brand_id, new.market_id
  from public.organizations o where o.id = new.organization_id;
  if new.brand_id is null then
    raise exception 'organization % not found', new.organization_id using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;

-- Soft delete (setting deleted_at) needs the module's "delete" permission, not just "edit".
create or replace function app.guard_soft_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is distinct from old.deleted_at
     and not app.has_perm(tg_argv[0], 'delete', new.brand_id, new.market_id) then
    raise exception 'not allowed to delete or restore this record' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger organizations_soft_delete before update on public.organizations
  for each row execute function app.guard_soft_delete('clients');

-- Staff: by permission (market scope applies). Clients: their own organization only.
-- Deleted rows are visible to Super Admin only (restore / purge).
alter table public.organizations enable row level security;
create policy organizations_read on public.organizations for select to authenticated
  using ((deleted_at is null or app.is_super_admin())
         and app.has_perm('clients', 'view', brand_id, market_id)
         and (app.is_staff() or id = (select app.my_organization())));
create policy organizations_insert on public.organizations for insert to authenticated
  with check (app.is_staff() and app.has_perm('clients', 'create', brand_id, market_id));
create policy organizations_update on public.organizations for update to authenticated
  using (app.is_staff() and app.has_perm('clients', 'edit', brand_id, market_id))
  with check (app.is_staff() and app.has_perm('clients', 'edit', brand_id, market_id));
create policy organizations_delete on public.organizations for delete to authenticated
  using (app.is_super_admin());
grant select, insert, update, delete on public.organizations to authenticated;

-- -----------------------------------------------------------------------------
-- contacts
-- -----------------------------------------------------------------------------
create table public.contacts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  brand_id        text not null references public.brands (id),
  market_id       uuid references public.markets (id),
  first_name      text not null default '',
  last_name       text not null default '',
  email           text check (email = lower(trim(email))),
  phone           text,
  mobile          text,
  job_title       text,
  is_primary      boolean not null default false,
  profile_id      uuid references public.profiles (id) on delete set null,
  notes           text,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  constraint contacts_has_name check (length(trim(first_name || last_name || coalesce(email, ''))) > 0)
);
comment on table public.contacts is 'People at a client. brand_id/market_id are copied from the organization.';
create unique index contacts_email_key on public.contacts (organization_id, email) where deleted_at is null and email is not null;
create unique index contacts_one_primary on public.contacts (organization_id) where is_primary and deleted_at is null;
create index contacts_org_idx on public.contacts (organization_id);
create index contacts_brand_idx on public.contacts (brand_id, market_id);
create index contacts_market_idx on public.contacts (market_id);
create index contacts_profile_idx on public.contacts (profile_id);
create trigger contacts_tags before insert or update of organization_id, brand_id, market_id on public.contacts
  for each row execute function app.inherit_org_tags();
create trigger contacts_touch before insert or update on public.contacts
  for each row execute function app.touch();
create trigger contacts_soft_delete before update on public.contacts
  for each row execute function app.guard_soft_delete('clients');
select app.enable_audit('public.contacts');

-- When an organization moves brand or market, its contacts follow.
create or replace function app.clients_sync_contacts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.contacts set brand_id = new.brand_id, market_id = new.market_id
  where organization_id = new.id;
  return null;
end $$;
create trigger organizations_sync_contacts after update of brand_id, market_id on public.organizations
  for each row when (old.brand_id is distinct from new.brand_id or old.market_id is distinct from new.market_id)
  execute function app.clients_sync_contacts();

alter table public.contacts enable row level security;
create policy contacts_read on public.contacts for select to authenticated
  using ((deleted_at is null or app.is_super_admin())
         and app.has_perm('clients', 'view', brand_id, market_id)
         and (app.is_staff() or organization_id = (select app.my_organization())));
create policy contacts_insert on public.contacts for insert to authenticated
  with check (app.is_staff() and app.has_perm('clients', 'edit', brand_id, market_id));
create policy contacts_update on public.contacts for update to authenticated
  using (app.is_staff() and app.has_perm('clients', 'edit', brand_id, market_id))
  with check (app.is_staff() and app.has_perm('clients', 'edit', brand_id, market_id));
create policy contacts_delete on public.contacts for delete to authenticated
  using (app.is_super_admin());
grant select, insert, update, delete on public.contacts to authenticated;

-- Picker for other modules (domains, services): id + name only, same RLS as organizations.
create view public.organization_options with (security_invoker = true) as
  select o.id, o.name, o.brand_id, o.market_id from public.organizations o where o.deleted_at is null;
grant select on public.organization_options to authenticated;

-- -----------------------------------------------------------------------------
-- Default access for system roles (Super Admin always passes). Edit in Admin -> Roles.
-- -----------------------------------------------------------------------------
insert into public.role_permissions (role_id, module_id, action, scope)
select r.id, 'clients', a.action, a.scope
from public.roles r
join (values
  ('employee',        'view', 'all'), ('employee',        'create', 'all'), ('employee',        'edit', 'all'),
  ('manager',         'view', 'all'), ('manager',         'create', 'all'), ('manager',         'edit', 'all'),
  ('manager',         'delete', 'all'),
  ('midwest_staff',   'view', 'market'), ('midwest_staff', 'create', 'market'), ('midwest_staff', 'edit', 'market'),
  ('midwest_manager', 'view', 'all'), ('midwest_manager', 'create', 'all'), ('midwest_manager', 'edit', 'all'),
  ('midwest_manager', 'delete', 'all')
) as a(role_key, action, scope) on a.role_key = r.key
on conflict do nothing;

-- Off by default (switch on per site in Admin -> Modules).
