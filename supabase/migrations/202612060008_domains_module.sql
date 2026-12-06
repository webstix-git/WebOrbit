-- Module: domains (client domains, registrar, expiry). Manifest: src/modules/domains/module.ts
-- Model: docs/migration/p1-data-model.md. Depends on: clients.
select app.register_module('domains', 'Domains', 'core',
  array['view', 'create', 'edit', 'delete', 'manage_settings'], 30, 'Client domains, registrars and expiry dates');

create table public.domains (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  brand_id        text not null references public.brands (id),
  market_id       uuid references public.markets (id),
  name            text not null check (name = lower(trim(name)) and name ~ '^[a-z0-9][a-z0-9.-]*\.[a-z0-9-]+$'),
  registrar       text,
  expires_on      date,
  auto_renew      boolean,
  dns_provider    text,
  status          text not null default 'active' check (status in ('active', 'inactive', 'transferred_out')),
  last_renewed_at timestamptz,
  last_checked_at timestamptz,
  notes           text,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid
);
comment on table public.domains is 'Client domains. brand_id/market_id are copied from the organization.';
comment on column public.domains.expires_on is 'Registration expiry (a calendar date, not a timestamp).';
create unique index domains_name_key on public.domains (name) where deleted_at is null;
create index domains_org_idx on public.domains (organization_id);
create index domains_brand_idx on public.domains (brand_id, market_id);
create index domains_market_idx on public.domains (market_id);
create index domains_expiry_idx on public.domains (expires_on) where deleted_at is null and status = 'active';
create trigger domains_tags before insert or update of organization_id, brand_id, market_id on public.domains
  for each row execute function app.inherit_org_tags();
create trigger domains_touch before insert or update on public.domains
  for each row execute function app.touch();
create trigger domains_soft_delete before update on public.domains
  for each row execute function app.guard_soft_delete('domains');
select app.enable_audit('public.domains');

-- Domains follow their organization when it moves brand or market.
create or replace function app.domains_sync_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.domains set brand_id = new.brand_id, market_id = new.market_id where organization_id = new.id;
  return null;
end $$;
create trigger organizations_sync_domains after update of brand_id, market_id on public.organizations
  for each row when (old.brand_id is distinct from new.brand_id or old.market_id is distinct from new.market_id)
  execute function app.domains_sync_org();

alter table public.domains enable row level security;
create policy domains_read on public.domains for select to authenticated
  using ((deleted_at is null or app.is_super_admin())
         and app.has_perm('domains', 'view', brand_id, market_id)
         and (app.is_staff() or organization_id = (select app.my_organization())));
create policy domains_insert on public.domains for insert to authenticated
  with check (app.is_staff() and app.has_perm('domains', 'create', brand_id, market_id));
create policy domains_update on public.domains for update to authenticated
  using (app.is_staff() and app.has_perm('domains', 'edit', brand_id, market_id))
  with check (app.is_staff() and app.has_perm('domains', 'edit', brand_id, market_id));
create policy domains_delete on public.domains for delete to authenticated
  using (app.is_super_admin());
grant select, insert, update, delete on public.domains to authenticated;

-- Who at the client is responsible for a domain. Link table: visibility follows the domain.
create table public.domain_contacts (
  domain_id  uuid not null references public.domains (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  role       text not null default 'primary' check (role in ('primary', 'secondary', 'other')),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  primary key (domain_id, contact_id)
);
create index domain_contacts_contact_idx on public.domain_contacts (contact_id);
select app.enable_audit('public.domain_contacts');

create or replace function app.domain_visible(p_domain uuid, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.domains d
                 where d.id = p_domain and d.deleted_at is null
                   and app.has_perm('domains', p_action, d.brand_id, d.market_id)
                   and (app.is_staff() or d.organization_id = app.my_organization()))
$$;

alter table public.domain_contacts enable row level security;
create policy domain_contacts_read on public.domain_contacts for select to authenticated
  using (app.domain_visible(domain_id, 'view'));
select app.policy_write('domain_contacts', $p$app.is_staff() and app.domain_visible(domain_id, 'edit')$p$);
grant select, insert, update, delete on public.domain_contacts to authenticated;

-- Default access for system roles. Edit in Admin -> Roles.
insert into public.role_permissions (role_id, module_id, action, scope)
select r.id, 'domains', a.action, a.scope
from public.roles r
join (values
  ('employee',        'view', 'all'), ('employee',        'create', 'all'), ('employee',        'edit', 'all'),
  ('manager',         'view', 'all'), ('manager',         'create', 'all'), ('manager',         'edit', 'all'),
  ('manager',         'delete', 'all'),
  ('midwest_staff',   'view', 'market'),
  ('midwest_manager', 'view', 'all')
) as a(role_key, action, scope) on a.role_key = r.key
on conflict do nothing;
