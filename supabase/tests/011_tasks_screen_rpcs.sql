-- =============================================================================
-- tasks_overview / tasks_lookups run as the caller: they return only what the read policies allow.
-- One transaction, rolled back. Run: npm run db:test.
-- =============================================================================
begin;

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000011a1', 'w-emp-a@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000011a2', 'w-emp-b@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000011a3', 'w-client@test.local', '{"kind":"client","brand_id":"webstix"}');
update public.profiles set status = 'active' where email like 'w-%@test.local';
update public.module_brands set enabled = (brand_id = 'webstix') where module_id = 'tasks';
insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000011a1', 'employee'), ('00000000-0000-4000-a000-0000000011a2', 'employee'),
             ('00000000-0000-4000-a000-0000000011a3', 'client_user')) p(id, key)
  on r.brand_id = 'webstix' and r.key = p.key;
insert into public.tasks (id, name, kind, internal_project_id, owner_id, billable_minutes) values
  ('00000000-0000-4000-f000-0000000011f1', 'W mine', 'internal', (select id from public.internal_projects limit 1), '00000000-0000-4000-a000-0000000011a1', 60),
  ('00000000-0000-4000-f000-0000000011f2', 'W other', 'internal', (select id from public.internal_projects limit 1), '00000000-0000-4000-a000-0000000011a2', 0);
insert into public.task_day_logs (task_id, profile_id, work_date, planned_minutes, actual_minutes) values
  ('00000000-0000-4000-f000-0000000011f1', '00000000-0000-4000-a000-0000000011a1', current_date, 30, 90);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000011a1","aal":"aal1"}';
do $$
declare o json := public.tasks_overview(current_date - 30);
begin
  assert json_array_length(o) = (select count(*) from public.tasks t where t.deleted_at is null
    and (t.status <> 'completed' or t.completed_at >= current_date - 30 or t.scheduled_on >= current_date - 30)),
    'FAIL 1a: overview = what the policy shows';
  assert exists (select 1 from json_array_elements(o) e where e->>'id' = '00000000-0000-4000-f000-0000000011f1'
    and (e->'sum'->>'total_minutes')::int = 90 and (e->'sum'->>'overrun_minutes')::int = 30
    and (e->'sum'->>'planned_minutes')::int = 30), 'FAIL 1b: own task with its time totals';
  assert not exists (select 1 from json_array_elements(o) e where e->>'id' = '00000000-0000-4000-f000-0000000011f2'),
    'FAIL 1c: no one else''s task';
  assert json_array_length(public.tasks_lookups()->'categories') = (select count(*) from public.task_categories), 'FAIL 1d: lookups';
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000011a3","aal":"aal1"}';
do $$ begin
  assert json_array_length(public.tasks_overview(current_date - 30)) = 0, 'FAIL 2a: a client sees no tasks';
  assert json_array_length(public.tasks_lookups()->'people') = 0, 'FAIL 2b: a client sees no staff list';
  assert json_array_length(public.tasks_lookups()->'categories') = 0, 'FAIL 2c: a client sees no task lists';
end $$;
reset role;

select 'ALL TASK SCREEN RPC TESTS PASSED' as result;
rollback;
