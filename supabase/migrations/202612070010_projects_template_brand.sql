-- projects: a template's stages are matched by name to the project's brand, so a WebStix template
-- works for a Midwest client's project (stages are per brand).
create or replace function public.project_apply_template(p_project uuid, p_template uuid) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  n int;
  v_brand text := (select p.brand_id from public.projects p where p.id = p_project);
begin
  insert into public.deliverables (project_id, stage_id, name, description, estimate_minutes, visibility, needs_approval, sort_order)
  select p_project,
         (select s2.id from public.project_stages s1
          join public.project_stages s2 on s2.brand_id = v_brand and s2.name = s1.name
          where s1.id = i.stage_id),
         i.name, i.description, i.estimate_minutes, i.visibility, i.needs_approval, i.sort_order
  from public.project_template_items i
  where i.template_id = p_template
  order by i.sort_order;
  get diagnostics n = row_count;
  update public.projects set template_id = p_template where id = p_project and template_id is distinct from p_template;
  return n;
end $$;
