-- Soft delete fix for clients, domains, services.
-- Postgres checks an UPDATE's new row against the SELECT policy too, so a read policy that hides
-- deleted rows makes "set deleted_at" fail. Instead: deleted rows stay visible to people who may
-- delete (and so restore) them; screens filter deleted_at is null themselves.
alter policy organizations_read on public.organizations
  using ((deleted_at is null or app.has_perm('clients', 'delete', brand_id, market_id))
         and app.has_perm('clients', 'view', brand_id, market_id)
         and (app.is_staff() or id = (select app.my_organization())));
alter policy contacts_read on public.contacts
  using ((deleted_at is null or app.has_perm('clients', 'delete', brand_id, market_id))
         and app.has_perm('clients', 'view', brand_id, market_id)
         and (app.is_staff() or organization_id = (select app.my_organization())));
alter policy domains_read on public.domains
  using ((deleted_at is null or app.has_perm('domains', 'delete', brand_id, market_id))
         and app.has_perm('domains', 'view', brand_id, market_id)
         and (app.is_staff() or organization_id = (select app.my_organization())));
alter policy client_services_read on public.client_services
  using ((deleted_at is null or app.has_perm('services', 'delete', brand_id, market_id))
         and app.has_perm('services', 'view', brand_id, market_id)
         and (app.is_staff() or organization_id = (select app.my_organization())));
