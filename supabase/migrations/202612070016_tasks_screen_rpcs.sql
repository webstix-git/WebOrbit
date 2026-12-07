-- One request per Tasks screen instead of ~30 (each request is a round trip to the database region; from India
-- that is 250-300 ms, so the number of requests decided how fast the screens felt).
-- Both functions run as the caller (security invoker): every row still goes through its table's read policy.
-- They return one JSON value, so the API's 1,000-row limit does not cut them short.

-- Tasks list, plan board, work board: open tasks and tasks completed or scheduled since p_since, with assignees and
-- time totals (same numbers as task_time_summary). The description is left out (the lists do not show it).
create or replace function public.tasks_overview(p_since date) returns json
language sql stable security invoker set search_path = '' as $$
  select coalesce(json_agg(json_build_object(
    'id', t.id, 'code', t.code, 'legacy_code', t.legacy_code, 'name', t.name, 'description', null,
    'type_id', t.type_id, 'category_id', t.category_id, 'kind', t.kind, 'organization_id', t.organization_id,
    'domain_id', t.domain_id, 'client_service_id', t.client_service_id, 'internal_project_id', t.internal_project_id,
    'project_id', t.project_id, 'deliverable_id', t.deliverable_id, 'owner_id', t.owner_id, 'status', t.status,
    'is_priority', t.is_priority, 'scheduled_on', t.scheduled_on, 'due_on', t.due_on,
    'billable_minutes', t.billable_minutes, 'billable_set_by', t.billable_set_by, 'billable_set_at', t.billable_set_at,
    'recurrence', t.recurrence, 'recurrence_every', t.recurrence_every, 'recurrence_until', t.recurrence_until,
    'recurrence_parent_id', t.recurrence_parent_id, 'tags', t.tags, 'completed_at', t.completed_at,
    'deleted_at', t.deleted_at, 'created_at', t.created_at, 'created_by', t.created_by,
    'task_assignees', coalesce((select json_agg(json_build_object('profile_id', a.profile_id))
                                from public.task_assignees a where a.task_id = t.id), '[]'::json),
    'sum', json_build_object(
      'task_id', t.id, 'billable_minutes', t.billable_minutes,
      'planned_minutes', coalesce(l.planned, 0), 'total_minutes', coalesce(l.actual, 0),
      'within_billable_minutes', least(coalesce(l.actual, 0), t.billable_minutes),
      'overrun_minutes', case when t.billable_minutes > 0 then greatest(coalesce(l.actual, 0) - t.billable_minutes, 0) else 0 end)
  ) order by t.scheduled_on desc nulls last, t.id), '[]'::json)
  from public.tasks t
  left join lateral (
    select sum(d.planned_minutes)::int as planned, sum(d.actual_minutes)::int as actual
    from public.task_day_logs d where d.task_id = t.id) l on true
  where t.deleted_at is null
    and (t.status <> 'completed' or t.completed_at >= p_since or t.scheduled_on >= p_since)
$$;

-- Everything the task screens and the task form look up (names, pickers, settings), in one go.
create or replace function public.tasks_lookups() returns json
language sql stable security invoker set search_path = '' as $$
  select json_build_object(
    'people', coalesce((select json_agg(json_build_object(
                'id', p.id, 'name', coalesce(nullif(p.display_name, ''), nullif(p.full_name, ''), 'Unnamed'),
                'in_my_team', p.id = any (coalesce((select array_agg(x) from public.my_team() x), '{}')),
                'timezone', p.timezone) order by p.full_name)
              from public.profiles p
              where p.kind = 'staff' and p.brand_id = 'webstix' and p.status = 'active'), '[]'::json),
    'organizations', coalesce((select json_agg(json_build_object('id', o.id, 'name', o.name) order by o.name)
              from public.organization_options o), '[]'::json),
    'domains', coalesce((select json_agg(json_build_object('id', d.id, 'name', d.name, 'organization_id', d.organization_id) order by d.name)
              from public.domain_options d), '[]'::json),
    'services', coalesce((select json_agg(json_build_object('id', s.id, 'name', s.name, 'organization_id', s.organization_id) order by s.name)
              from public.client_service_options s), '[]'::json),
    'types', coalesce((select json_agg(json_build_object('id', x.id, 'name', x.name, 'sort_order', x.sort_order, 'is_active', x.is_active)
                       order by x.sort_order, x.name) from public.task_types x), '[]'::json),
    'categories', coalesce((select json_agg(json_build_object('id', x.id, 'name', x.name, 'sort_order', x.sort_order,
                       'is_active', x.is_active, 'links_to', x.links_to) order by x.sort_order, x.name)
              from public.task_categories x), '[]'::json),
    'projects', coalesce((select json_agg(json_build_object('id', x.id, 'name', x.name, 'sort_order', x.sort_order, 'is_active', x.is_active)
                       order by x.sort_order, x.name) from public.internal_projects x), '[]'::json),
    'clientProjects', coalesce((select json_agg(json_build_object('id', p.id, 'name', p.name, 'organization_id', p.organization_id,
                       'type', p.type) order by p.name) from public.project_options p), '[]'::json),
    'deliverables', coalesce((select json_agg(json_build_object('id', d.id, 'name', d.name, 'project_id', d.project_id,
                       'stage', d.stage) order by d.name) from public.deliverable_options d), '[]'::json),
    'settings', coalesce((select json_agg(json_build_object('module_id', s.module_id, 'key', s.key, 'scope_type', s.scope_type,
                       'brand_id', s.brand_id, 'market_id', s.market_id, 'value', s.value))
              from public.module_settings s where s.module_id = 'tasks'), '[]'::json))
$$;

revoke execute on function public.tasks_overview(date), public.tasks_lookups() from public, anon;
grant execute on function public.tasks_overview(date), public.tasks_lookups() to authenticated;
