-- Picker views other modules read instead of each other's tables (docs/engineering/modules.md).
-- clients: contacts (domains, services use it). Same RLS as contacts.
create view public.contact_options with (security_invoker = true) as
  select c.id, c.organization_id, trim(c.first_name || ' ' || c.last_name) as name, c.email, c.is_primary
  from public.contacts c where c.deleted_at is null;
grant select on public.contact_options to authenticated;

-- Performance advisor: cover the (market_id, brand_id) foreign key on organizations.
drop index if exists public.organizations_market_idx;
create index organizations_market_brand_idx on public.organizations (market_id, brand_id);

-- domains: picker view for other modules (services), same RLS as domains.
create view public.domain_options with (security_invoker = true) as
  select d.id, d.name, d.organization_id from public.domains d where d.deleted_at is null;
grant select on public.domain_options to authenticated;
