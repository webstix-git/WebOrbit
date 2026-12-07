-- =============================================================================
-- Tasks: the categories list becomes "Task type" on the task form. A task type can link to a module:
-- Project -> projects (pick a project and deliverable), Ticket -> tickets, SEO -> seo (both built later).
-- =============================================================================

alter table public.task_categories
  add column links_to text check (links_to in ('projects', 'tickets', 'seo'));

comment on column public.task_categories.links_to is
  'Module a task of this type links to: projects (project + deliverable pickers), tickets, seo. Null = no link.';

insert into public.task_categories (brand_id, name, sort_order)
select distinct brand_id, 'Ticket', 15 from public.task_categories
on conflict (brand_id, name) do nothing;

update public.task_categories set links_to = case name
    when 'Project' then 'projects'
    when 'Ticket'  then 'tickets'
    when 'SEO'     then 'seo'
  end
where name in ('Project', 'Ticket', 'SEO');
