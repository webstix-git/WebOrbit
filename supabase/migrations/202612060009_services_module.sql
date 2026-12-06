-- Module: services (WebStix catalog + what each client has). Manifest: src/modules/services/module.ts
-- Model: docs/migration/p1-data-model.md. Depends on: clients, domains.
-- The catalog belongs to WebStix; services can be assigned to clients of either brand.
select app.register_module('services', 'Services', 'core',
  array['view', 'create', 'edit', 'delete', 'manage_catalog', 'manage_settings'], 20,
  'Service catalog, client services and renewals');

create table public.service_categories (
  id         uuid primary key default gen_random_uuid(),
  brand_id   text not null default 'webstix' references public.brands (id),
  name       text not null check (length(trim(name)) > 0),
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (brand_id, name)
);
create trigger service_categories_touch before insert or update on public.service_categories
  for each row execute function app.touch();
select app.enable_audit('public.service_categories');

create table public.services (
  id                    uuid primary key default gen_random_uuid(),
  brand_id              text not null default 'webstix' references public.brands (id),
  category_id           uuid references public.service_categories (id) on delete set null,
  name                  text not null check (length(trim(name)) > 0),
  description           text,
  default_billing_cycle text not null default 'monthly'
                        check (default_billing_cycle in ('one_time', 'monthly', 'annual', 'with_hosting')),
  default_price         numeric(10, 2) check (default_price >= 0),
  is_active             boolean not null default true,
  created_at            timestamptz not null default now(),
  created_by            uuid,
  updated_at            timestamptz not null default now(),
  updated_by            uuid,
  unique (brand_id, name)
);
create index services_category_idx on public.services (category_id);
create trigger services_touch before insert or update on public.services
  for each row execute function app.touch();
select app.enable_audit('public.services');

-- Catalog: readable by anyone who may use services (any brand), editable with manage_catalog.
alter table public.service_categories enable row level security;
alter table public.services enable row level security;
create policy service_categories_read on public.service_categories for select to authenticated
  using (app.has_perm('services', 'view'));
select app.policy_write('service_categories', $p$app.has_perm('services', 'manage_catalog', brand_id)$p$);
create policy services_read on public.services for select to authenticated
  using (app.has_perm('services', 'view'));
select app.policy_write('services', $p$app.has_perm('services', 'manage_catalog', brand_id)$p$);
grant select, insert, update, delete on public.service_categories, public.services to authenticated;

-- -----------------------------------------------------------------------------
-- client_services: a service a client has (old domain_services). Kept close to an
-- invoice line so invoicing (later) needs no model change.
-- -----------------------------------------------------------------------------
create table public.client_services (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  brand_id        text not null references public.brands (id),
  market_id       uuid references public.markets (id),
  service_id      uuid not null references public.services (id),
  domain_id       uuid references public.domains (id) on delete set null,
  billing_cycle   text not null check (billing_cycle in ('one_time', 'monthly', 'annual', 'with_hosting')),
  price           numeric(10, 2) check (price >= 0),
  currency        text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  start_date      date,
  end_date        date,
  next_renewal_on date,
  status          text not null default 'active' check (status in ('active', 'paused', 'cancelled')),
  notes           text,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  constraint client_services_dates check (end_date is null or start_date is null or end_date >= start_date)
);
comment on table public.client_services is 'Services a client has. brand_id/market_id are copied from the organization.';
comment on column public.client_services.next_renewal_on is 'Filled from start_date + billing cycle when left empty.';
create index client_services_org_idx on public.client_services (organization_id);
create index client_services_service_idx on public.client_services (service_id);
create index client_services_domain_idx on public.client_services (domain_id);
create index client_services_brand_idx on public.client_services (brand_id, market_id);
create index client_services_market_idx on public.client_services (market_id);
create index client_services_renewal_idx on public.client_services (next_renewal_on)
  where deleted_at is null and status = 'active';

-- Next renewal = the first cycle date after today, when not given. One-time services do not renew.
create or replace function app.client_services_renewal() returns trigger
language plpgsql set search_path = '' as $$
declare
  step interval := case new.billing_cycle when 'monthly' then interval '1 month'
                                          when 'annual' then interval '1 year' end;
  d date;
begin
  if new.billing_cycle = 'one_time' then
    new.next_renewal_on := null;
  elsif new.next_renewal_on is null and new.start_date is not null and step is not null then
    d := new.start_date;
    while d <= current_date loop d := (d + step)::date; end loop;
    new.next_renewal_on := d;
  end if;
  return new;
end $$;

create trigger client_services_tags before insert or update of organization_id, brand_id, market_id
  on public.client_services for each row execute function app.inherit_org_tags();
create trigger client_services_touch before insert or update on public.client_services
  for each row execute function app.touch();
create trigger client_services_renewal before insert or update of billing_cycle, start_date, next_renewal_on
  on public.client_services for each row execute function app.client_services_renewal();
create trigger client_services_soft_delete before update on public.client_services
  for each row execute function app.guard_soft_delete('services');
select app.enable_audit('public.client_services');

create or replace function app.services_sync_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.client_services set brand_id = new.brand_id, market_id = new.market_id where organization_id = new.id;
  return null;
end $$;
create trigger organizations_sync_services after update of brand_id, market_id on public.organizations
  for each row when (old.brand_id is distinct from new.brand_id or old.market_id is distinct from new.market_id)
  execute function app.services_sync_org();

alter table public.client_services enable row level security;
create policy client_services_read on public.client_services for select to authenticated
  using ((deleted_at is null or app.is_super_admin())
         and app.has_perm('services', 'view', brand_id, market_id)
         and (app.is_staff() or organization_id = (select app.my_organization())));
create policy client_services_insert on public.client_services for insert to authenticated
  with check (app.is_staff() and app.has_perm('services', 'create', brand_id, market_id));
create policy client_services_update on public.client_services for update to authenticated
  using (app.is_staff() and app.has_perm('services', 'edit', brand_id, market_id))
  with check (app.is_staff() and app.has_perm('services', 'edit', brand_id, market_id));
create policy client_services_delete on public.client_services for delete to authenticated
  using (app.is_super_admin());
grant select, insert, update, delete on public.client_services to authenticated;

-- Default access for system roles. Edit in Admin -> Roles.
insert into public.role_permissions (role_id, module_id, action, scope)
select r.id, 'services', a.action, a.scope
from public.roles r
join (values
  ('employee',        'view', 'all'), ('employee',        'create', 'all'), ('employee',        'edit', 'all'),
  ('manager',         'view', 'all'), ('manager',         'create', 'all'), ('manager',         'edit', 'all'),
  ('manager',         'delete', 'all'), ('manager',       'manage_catalog', 'all'),
  ('midwest_staff',   'view', 'market'), ('midwest_staff', 'create', 'market'), ('midwest_staff', 'edit', 'market'),
  ('midwest_manager', 'view', 'all'), ('midwest_manager', 'create', 'all'), ('midwest_manager', 'edit', 'all'),
  ('midwest_manager', 'delete', 'all')
) as a(role_key, action, scope) on a.role_key = r.key
on conflict do nothing;
