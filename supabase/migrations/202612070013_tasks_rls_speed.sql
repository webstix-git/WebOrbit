-- Tasks read policies, fast at import scale (12k+ tasks, 16k+ day logs).
--
-- Before: every row called app.task_row_visible() -> app.has_perm() (5 queries) + app.perm_scope(), and the child
-- tables called app.task_visible() per row, which ran the same again for the parent task. The Tasks list and the
-- time summary timed out once the old planner was imported.
-- After: the same rule, but the per-user parts (brands, scope, team, tasks assigned to me or my team) are worked
-- out once per query ("(select ...)" makes Postgres evaluate them once), and each row only compares columns.
-- Child tables check "the task is one I can see" with one subquery on tasks (its RLS applies), not per row.
-- The rule itself is unchanged (task_row_visible stays for single-row checks: writes, timer, board functions).

-- Brands in which I have this permission (has_perm per brand, so every has_perm rule still applies).
create or replace function app.perm_brands(p_module text, p_action text) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(b.id), '{}') from public.brands b where app.has_perm(p_module, p_action, b.id)
$$;

-- The people whose tasks I see by involvement: me, plus my team when my scope for this action is "team".
create or replace function app.task_people(p_action text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then '{}'::uuid[]
              when app.perm_scope('tasks', p_action) = 'team'
                then array[auth.uid()] || coalesce((select array_agg(t) from app.my_team_ids() t), '{}')
              else array[auth.uid()] end
$$;

-- Tasks assigned to any of these people (security definer: no RLS loop between tasks and task_assignees).
create or replace function app.tasks_assigned_to(p_people uuid[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct a.task_id from public.task_assignees a where a.profile_id = any (p_people)
$$;

revoke execute on function app.perm_brands(text, text), app.task_people(text), app.tasks_assigned_to(uuid[])
  from public, anon;
grant execute on function app.perm_brands(text, text), app.task_people(text), app.tasks_assigned_to(uuid[])
  to authenticated;

-- Same as: (deleted_at is null or has_perm(delete, brand)) and task_row_visible(..., 'view').
drop policy tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated
  using (
    brand_id = any ((select app.perm_brands('tasks', 'view'))::text[])
    and (deleted_at is null or brand_id = any ((select app.perm_brands('tasks', 'delete'))::text[]))
    and (
         (select app.perm_scope('tasks', 'view')) = 'all'
      or owner_id = any ((select app.task_people('view'))::uuid[])
      or created_by = (select auth.uid())
      or id in (select app.tasks_assigned_to((select app.task_people('view'))))
    )
  );

-- Child tables: "a task I can see, not deleted" through the tasks policy above.
drop policy task_assignees_read on public.task_assignees;
create policy task_assignees_read on public.task_assignees for select to authenticated
  using (task_id in (select t.id from public.tasks t where t.deleted_at is null));

drop policy task_day_logs_read on public.task_day_logs;
create policy task_day_logs_read on public.task_day_logs for select to authenticated
  using (task_id in (select t.id from public.tasks t where t.deleted_at is null));

drop policy task_time_entries_read on public.task_time_entries;
create policy task_time_entries_read on public.task_time_entries for select to authenticated
  using (profile_id = (select auth.uid()) or task_id in (select t.id from public.tasks t where t.deleted_at is null));

drop policy task_comments_read on public.task_comments;
create policy task_comments_read on public.task_comments for select to authenticated
  using (task_id in (select t.id from public.tasks t where t.deleted_at is null));

drop policy task_activity_read on public.task_activity;
create policy task_activity_read on public.task_activity for select to authenticated
  using (task_id in (select t.id from public.tasks t where t.deleted_at is null));

-- Helps "tasks assigned to these people".
create index if not exists task_assignees_profile_idx on public.task_assignees (profile_id, task_id);
