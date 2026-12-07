-- =============================================================================
-- Tasks boards: status drives the timer; moving a plan between days. One transaction, rolled back.
-- Run: npm run db:test. Fixtures follow 003_tasks_rls.sql.
-- =============================================================================
begin;

-- c1 employee A, c2 employee B (not on the team), c3 manager of A
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000000c1', 'b-emp-a@test.local',   '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000c2', 'b-emp-b@test.local',   '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000c3', 'b-manager@test.local', '{"kind":"staff","brand_id":"webstix"}');
update public.profiles set status = 'active', timezone = 'UTC' where email like 'b-%@test.local';
insert into public.teams (id, brand_id, name) values ('00000000-0000-4000-e000-0000000000c3', 'webstix', 'B team');
insert into public.team_members (team_id, profile_id, is_lead) values
  ('00000000-0000-4000-e000-0000000000c3', '00000000-0000-4000-a000-0000000000c3', true),
  ('00000000-0000-4000-e000-0000000000c3', '00000000-0000-4000-a000-0000000000c1', false);
update public.module_brands set enabled = (brand_id = 'webstix') where module_id = 'tasks';
insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000000c1', 'employee'),
             ('00000000-0000-4000-a000-0000000000c2', 'employee'),
             ('00000000-0000-4000-a000-0000000000c3', 'manager')) p(id, key)
  on r.brand_id = 'webstix' and r.key = p.key;

-- Three internal tasks: X and Y for A, Z for B.
insert into public.tasks (id, name, kind, internal_project_id, owner_id, created_by)
select v.id::uuid, v.name, 'internal', (select id from public.internal_projects where name = 'Training'), v.owner::uuid, v.owner::uuid
from (values ('00000000-0000-4000-f000-0000000000b1', 'B task X', '00000000-0000-4000-a000-0000000000c1'),
             ('00000000-0000-4000-f000-0000000000b2', 'B task Y', '00000000-0000-4000-a000-0000000000c1'),
             ('00000000-0000-4000-f000-0000000000b3', 'B task Z', '00000000-0000-4000-a000-0000000000c2')) v(id, name, owner);

-- ---------- 1. starting Y puts X on hold and logs X's time ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000c1","aal":"aal1"}';
do $$ begin
  perform public.tasks_timer_start('00000000-0000-4000-f000-0000000000b1');
  assert (select status from public.tasks where id = '00000000-0000-4000-f000-0000000000b1') = 'in_progress', 'FAIL 1a: X in progress';
  reset role;
  update public.task_time_entries set started_at = now() - interval '30 minutes'
   where profile_id = '00000000-0000-4000-a000-0000000000c1' and ended_at is null;
  set local role authenticated;
  perform public.tasks_timer_start('00000000-0000-4000-f000-0000000000b2');
  assert (select status from public.tasks where id = '00000000-0000-4000-f000-0000000000b1') = 'on_hold', 'FAIL 1b: X went on hold';
  assert (select status from public.tasks where id = '00000000-0000-4000-f000-0000000000b2') = 'in_progress', 'FAIL 1c: Y in progress';
  assert (select actual_minutes from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b1') = 30,
    'FAIL 1d: X''s 30 minutes logged';
  assert (select count(*) from public.task_time_entries where profile_id = auth.uid() and ended_at is null) = 1, 'FAIL 1e: one running';
  -- Starting again on the running task changes nothing.
  perform public.tasks_timer_start('00000000-0000-4000-f000-0000000000b2');
  assert (select count(*) from public.task_time_entries where task_id = '00000000-0000-4000-f000-0000000000b2') = 1, 'FAIL 1f: no duplicate';
end $$;

-- ---------- 2. status On hold stops the timer; Completed stops it too; completed cannot be started ----------
do $$ begin
  reset role;
  update public.task_time_entries set started_at = now() - interval '20 minutes'
   where profile_id = '00000000-0000-4000-a000-0000000000c1' and ended_at is null;
  set local role authenticated;
  update public.tasks set status = 'on_hold' where id = '00000000-0000-4000-f000-0000000000b2';
  assert (select count(*) from public.task_time_entries where profile_id = auth.uid() and ended_at is null) = 0, 'FAIL 2a: stopped';
  assert (select actual_minutes from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b2') = 20, 'FAIL 2b: logged';
  perform public.tasks_timer_start('00000000-0000-4000-f000-0000000000b2');
  update public.tasks set status = 'completed' where id = '00000000-0000-4000-f000-0000000000b2';
  assert (select count(*) from public.task_time_entries where profile_id = auth.uid() and ended_at is null) = 0, 'FAIL 2c: completed stops';
  begin
    perform public.tasks_timer_start('00000000-0000-4000-f000-0000000000b2');
    raise exception 'FAIL 2d: timer on a completed task';
  exception when check_violation then null;
  end;
end $$;

-- ---------- 3. moving a plan: merges, keeps actual time in place ----------
-- d = the day test 1 logged X's time on (yesterday when run just after midnight).
do $$
declare d date := (select work_date from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b1');
begin
  insert into public.task_day_logs (task_id, work_date, planned_minutes)
  values ('00000000-0000-4000-f000-0000000000b1', d + 1, 120), ('00000000-0000-4000-f000-0000000000b1', d + 2, 60);
  perform public.tasks_move_plan('00000000-0000-4000-f000-0000000000b1', auth.uid(), d + 1, d + 2);
  assert (select planned_minutes from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b1' and work_date = d + 2) = 180,
    'FAIL 3a: merged into the target day';
  assert not exists (select 1 from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b1' and work_date = d + 1),
    'FAIL 3b: empty source removed';
  -- Today's row has 30 min actual: moving its plan keeps the row and the actual.
  update public.task_day_logs set planned_minutes = 45 where task_id = '00000000-0000-4000-f000-0000000000b1' and work_date = d;
  perform public.tasks_move_plan('00000000-0000-4000-f000-0000000000b1', auth.uid(), d, d + 3);
  assert (select row(planned_minutes, actual_minutes)::text from public.task_day_logs
          where task_id = '00000000-0000-4000-f000-0000000000b1' and work_date = d) = '(0,30)', 'FAIL 3c: actual stays';
end $$;

-- ---------- 4. B cannot move A's plan; the manager can ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000c2","aal":"aal1"}';
do $$ begin
  begin
    perform public.tasks_move_plan('00000000-0000-4000-f000-0000000000b1', '00000000-0000-4000-a000-0000000000c1',
      (select max(work_date) - 1 from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b1'),
      (select max(work_date) + 1 from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b1'));
    raise exception 'FAIL 4a: B moved A''s plan';
  exception when no_data_found or insufficient_privilege then null;
  end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000c3","aal":"aal1"}';
do $$ begin
  perform public.tasks_move_plan('00000000-0000-4000-f000-0000000000b1', '00000000-0000-4000-a000-0000000000c1',
      (select max(work_date) - 1 from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b1'),
      (select max(work_date) + 1 from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b1'));
  assert (select planned_minutes from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b1' and work_date = (select min(work_date) + 4 from public.task_day_logs where task_id = '00000000-0000-4000-f000-0000000000b1')) = 180,
    'FAIL 4b: manager moved the team''s plan';
  -- The manager sees A's running timer state (none) and A's tasks; B's task Z is not on the team.
  assert (select count(*) from public.tasks where name like 'B task %') = 2, 'FAIL 4c: manager sees only A''s tasks';
end $$;

reset role;
select 'ALL TASKS BOARD TESTS PASSED' as result;
rollback;
