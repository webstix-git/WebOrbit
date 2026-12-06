-- Module: services. Picker view for other modules (tasks link a task to a client's service). Same RLS as client_services.
create view public.client_service_options with (security_invoker = true) as
  select cs.id, cs.organization_id, cs.domain_id, s.name, cs.status
  from public.client_services cs join public.services s on s.id = cs.service_id
  where cs.deleted_at is null;
grant select on public.client_service_options to authenticated;
