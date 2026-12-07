-- Read policies that stay fast with real data (same pattern as 202612070013_tasks_rls_speed).
--
-- Before: each row called app.has_perm(module, action, brand, market) (about 5 queries), and deliverables / project
-- members called app.project_visible() per row, which ran the project rule again. Measured on dev with the imported
-- data: deliverable options 1.5-2.1 s, late work 0.6-0.9 s, clients / domains / projects 0.2-0.3 s each.
-- After: the user's brands, markets, scope and team are worked out once per query ("(select ...)"), rows only compare
-- columns, and child rows check their parent with one subquery (the parent's policy applies).
-- The rules are unchanged; the per-row functions stay for single-row checks (writes, RPCs). Test 010 compares the
-- new policies with the old functions for every kind of user.

-- has_perm(module, action, brand, market) for a row with a market = allowed for the brand, and either a grant that is
-- not market-scoped (or Super Admin), or the row's market is one of mine.
create or replace function app.perm_market_free(p_module text, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_super_admin() or exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.profiles p on p.id = ur.profile_id and p.status = 'active'
    where ur.profile_id = auth.uid() and rp.module_id = p_module and rp.action = p_action and rp.scope <> 'market')
$$;

create or replace function app.my_market_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(pm.market_id), '{}') from public.profile_markets pm where pm.profile_id = auth.uid()
$$;

-- People whose rows I see by involvement: me, plus my team when my scope for this permission is "team".
create or replace function app.scope_people(p_module text, p_action text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then '{}'::uuid[]
              when app.perm_scope(p_module, p_action) = 'team'
                then array[auth.uid()] || coalesce((select array_agg(t) from app.my_team_ids() t), '{}')
              else array[auth.uid()] end
$$;

-- Projects these people are members of; projects with a task I own or am assigned to (no RLS loop: definer).
create or replace function app.projects_of_people(p_people uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct m.project_id from public.project_members m where m.profile_id = any (p_people)
$$;
create or replace function app.projects_with_my_tasks() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct t.project_id from public.tasks t
  where t.project_id is not null and t.deleted_at is null
    and (t.owner_id = auth.uid()
         or exists (select 1 from public.task_assignees a where a.task_id = t.id and a.profile_id = auth.uid()))
$$;

revoke execute on function app.perm_market_free(text, text), app.my_market_ids(), app.scope_people(text, text),
  app.projects_of_people(uuid[]), app.projects_with_my_tasks() from public, anon;
grant execute on function app.perm_market_free(text, text), app.my_market_ids(), app.scope_people(text, text),
  app.projects_of_people(uuid[]), app.projects_with_my_tasks() to authenticated;

-- ---------- Clients, domains, client services: has_perm(module, action, brand_id, market_id) per row ----------
drop policy organizations_read on public.organizations;
create policy organizations_read on public.organizations for select to authenticated
  using (
    (deleted_at is null or (brand_id = any ((select app.perm_brands('clients', 'delete'))::text[])
       and (market_id is null or (select app.perm_market_free('clients', 'delete')) or market_id = any ((select app.my_market_ids())::uuid[]))))
    and brand_id = any ((select app.perm_brands('clients', 'view'))::text[])
    and (market_id is null or (select app.perm_market_free('clients', 'view')) or market_id = any ((select app.my_market_ids())::uuid[]))
    and ((select app.is_staff()) or id = (select app.my_organization()))
  );

drop policy domains_read on public.domains;
create policy domains_read on public.domains for select to authenticated
  using (
    (deleted_at is null or (brand_id = any ((select app.perm_brands('domains', 'delete'))::text[])
       and (market_id is null or (select app.perm_market_free('domains', 'delete')) or market_id = any ((select app.my_market_ids())::uuid[]))))
    and brand_id = any ((select app.perm_brands('domains', 'view'))::text[])
    and (market_id is null or (select app.perm_market_free('domains', 'view')) or market_id = any ((select app.my_market_ids())::uuid[]))
    and ((select app.is_staff()) or organization_id = (select app.my_organization()))
  );

drop policy client_services_read on public.client_services;
create policy client_services_read on public.client_services for select to authenticated
  using (
    (deleted_at is null or (brand_id = any ((select app.perm_brands('services', 'delete'))::text[])
       and (market_id is null or (select app.perm_market_free('services', 'delete')) or market_id = any ((select app.my_market_ids())::uuid[]))))
    and brand_id = any ((select app.perm_brands('services', 'view'))::text[])
    and (market_id is null or (select app.perm_market_free('services', 'view')) or market_id = any ((select app.my_market_ids())::uuid[]))
    and ((select app.is_staff()) or organization_id = (select app.my_organization()))
  );

drop policy services_read on public.services;
create policy services_read on public.services for select to authenticated
  using ((select app.has_perm('services', 'view')));

-- ---------- Projects: app.project_row_visible(..., 'view') without per-row calls ----------
drop policy projects_read on public.projects;
create policy projects_read on public.projects for select to authenticated
  using (
    (deleted_at is null or ((select app.is_staff())
       and brand_id = any ((select app.perm_brands('projects', 'delete'))::text[])
       and (market_id is null or (select app.perm_market_free('projects', 'delete')) or market_id = any ((select app.my_market_ids())::uuid[]))))
    and brand_id = any ((select app.perm_brands('projects', 'view'))::text[])
    and (market_id is null or (select app.perm_market_free('projects', 'view')) or market_id = any ((select app.my_market_ids())::uuid[]))
    and case when (select app.is_staff()) then
           (select app.perm_scope('projects', 'view')) in ('all', 'market')
        or created_by = any ((select app.scope_people('projects', 'view'))::uuid[])
        or id in (select app.projects_of_people((select app.scope_people('projects', 'view'))))
        or id in (select app.projects_with_my_tasks())
      else type <> 'internal' and organization_id is not null and organization_id = (select app.my_organization())
    end
  );

-- Children: "a project I can see, not deleted" through the policy above (was app.project_visible per row).
drop policy deliverables_read on public.deliverables;
create policy deliverables_read on public.deliverables for select to authenticated
  using (
    (deleted_at is null or (select app.is_staff()))
    and ((select app.is_staff()) or visibility = 'client')
    and project_id in (select p.id from public.projects p where p.deleted_at is null)
  );

drop policy project_members_read on public.project_members;
create policy project_members_read on public.project_members for select to authenticated
  using (project_id in (select p.id from public.projects p where p.deleted_at is null));

drop policy project_stages_read on public.project_stages;
create policy project_stages_read on public.project_stages for select to authenticated
  using (brand_id = any ((select app.perm_brands('projects', 'view'))::text[]));
drop policy project_statuses_read on public.project_statuses;
create policy project_statuses_read on public.project_statuses for select to authenticated
  using (brand_id = any ((select app.perm_brands('projects', 'view'))::text[]));

-- ---------- Tasks lists and late work ----------
drop policy task_types_read on public.task_types;
create policy task_types_read on public.task_types for select to authenticated using ((select app.has_perm('tasks', 'view')));
drop policy task_categories_read on public.task_categories;
create policy task_categories_read on public.task_categories for select to authenticated using ((select app.has_perm('tasks', 'view')));
drop policy internal_projects_read on public.internal_projects;
create policy internal_projects_read on public.internal_projects for select to authenticated using ((select app.has_perm('tasks', 'view')));

-- Same as app.late_work_visible(profile_id).
drop policy late_work_sessions_read on public.late_work_sessions;
create policy late_work_sessions_read on public.late_work_sessions for select to authenticated
  using (
    (select app.has_perm('tasks', 'view'))
    and (profile_id = (select auth.uid())
         or (select app.perm_scope('tasks', 'view')) = 'all'
         or ((select app.perm_scope('tasks', 'view')) = 'team'
             and profile_id = any ((select app.scope_people('tasks', 'view'))::uuid[])))
  );
drop policy late_work_items_read on public.late_work_items;
create policy late_work_items_read on public.late_work_items for select to authenticated
  using (session_id in (select s.id from public.late_work_sessions s));

create index if not exists project_members_profile_idx on public.project_members (profile_id, project_id);
