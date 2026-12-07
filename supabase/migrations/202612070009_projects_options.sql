-- projects: picker views other modules read (Tasks & Time: Project → Deliverable on a task).
-- Same RLS as the tables (security_invoker). Closed projects are left out of the picker.
create view public.project_options with (security_invoker = true) as
  select p.id, p.code || ' ' || p.name as name, p.organization_id, p.type
  from public.projects p
  left join public.project_statuses s on s.id = p.status_id
  where p.deleted_at is null and not coalesce(s.is_closed, false);
grant select on public.project_options to authenticated;

create view public.deliverable_options with (security_invoker = true) as
  select d.id, d.name, d.project_id, d.status, st.name as stage
  from public.deliverables d
  left join public.project_stages st on st.id = d.stage_id
  where d.deleted_at is null;
grant select on public.deliverable_options to authenticated;
