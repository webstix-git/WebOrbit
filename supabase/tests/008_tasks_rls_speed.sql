-- =============================================================================
-- Tasks read policies (migration 202612070013_tasks_rls_speed): the fast policies must show exactly the rows the
-- per-row rule app.task_row_visible() allows, for every kind of user, on tasks and on every child table.
-- One transaction, rolled back. Run: npm run db:test. Pattern: see 001_platform_rls.sql
-- =============================================================================
begin;

-- b1 employee A, b2 employee B, b3 employee C, b4 manager leading a team with A, b5 Midwest staff, b7 Super Admin
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000008b1', 's-emp-a@test.local',   '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000008b2', 's-emp-b@test.local',   '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000008b3', 's-emp-c@test.local',   '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000008b4', 's-manager@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000008b5', 's-mwstaff@test.local', '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000008b7', 's-super@test.local',   '{"kind":"staff","brand_id":"webstix"}');
update public.profiles set status = 'active' where email like 's-%@test.local';
insert into public.teams (id, brand_id, name) values ('00000000-0000-4000-e000-0000000008b4', 'webstix', 'S team');
insert into public.team_members (team_id, profile_id, is_lead) values
  ('00000000-0000-4000-e000-0000000008b4', '00000000-0000-4000-a000-0000000008b4', true),
  ('00000000-0000-4000-e000-0000000008b4', '00000000-0000-4000-a000-0000000008b1', false);
update public.module_brands set enabled = (brand_id = 'webstix') where module_id = 'tasks';

insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000008b1', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000008b2', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000008b3', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000008b4', 'webstix', 'manager'),
             ('00000000-0000-4000-a000-0000000008b5', 'midwest', 'midwest_staff'),
             ('00000000-0000-4000-a000-0000000008b7', 'webstix', 'super_admin')) p(id, brand, key)
  on r.brand_id = p.brand and r.key = p.key;

-- Tasks (made as the owner of the database, so no policy is involved in setting them up):
-- f1 A's; f2 B's, A assigned; f3 C's, created by A; f4 C's, B assigned; f5 A's, deleted; f6 C's only.
insert into public.tasks (id, name, kind, internal_project_id, owner_id, created_by, deleted_at)
select x.id::uuid, 'S task', 'internal', (select id from public.internal_projects limit 1), x.owner::uuid, x.creator::uuid, x.deleted
from (values
  ('00000000-0000-4000-f000-0000000008f1', '00000000-0000-4000-a000-0000000008b1', '00000000-0000-4000-a000-0000000008b1', null::timestamptz),
  ('00000000-0000-4000-f000-0000000008f2', '00000000-0000-4000-a000-0000000008b2', '00000000-0000-4000-a000-0000000008b2', null),
  ('00000000-0000-4000-f000-0000000008f3', '00000000-0000-4000-a000-0000000008b3', '00000000-0000-4000-a000-0000000008b1', null),
  ('00000000-0000-4000-f000-0000000008f4', '00000000-0000-4000-a000-0000000008b3', '00000000-0000-4000-a000-0000000008b3', null),
  ('00000000-0000-4000-f000-0000000008f5', '00000000-0000-4000-a000-0000000008b1', '00000000-0000-4000-a000-0000000008b1', now()),
  ('00000000-0000-4000-f000-0000000008f6', '00000000-0000-4000-a000-0000000008b3', '00000000-0000-4000-a000-0000000008b3', null)
) x(id, owner, creator, deleted);
insert into public.task_assignees (task_id, profile_id) values
  ('00000000-0000-4000-f000-0000000008f2', '00000000-0000-4000-a000-0000000008b1'),
  ('00000000-0000-4000-f000-0000000008f4', '00000000-0000-4000-a000-0000000008b2');
-- One day log, timer entry and comment on every task (activity rows come from the triggers).
insert into public.task_day_logs (task_id, profile_id, work_date, actual_minutes)
select t.id, t.owner_id, current_date, 30 from public.tasks t where t.id::text like '00000000-0000-4000-f000-0000000008f%';
insert into public.task_time_entries (task_id, profile_id, started_at, ended_at, minutes)
select t.id, '00000000-0000-4000-a000-0000000008b3', now() - interval '1 hour', now(), 60
from public.tasks t where t.id::text like '00000000-0000-4000-f000-0000000008f%';
insert into public.task_comments (task_id, author_id, body)
select t.id, t.owner_id, 'S note' from public.tasks t where t.id::text like '00000000-0000-4000-f000-0000000008f%';

-- ---------- 1. every user: what the policies show = what the per-row rule allows ----------
do $$
declare
  u uuid;
  expected uuid[];
  live uuid[];
  seen uuid[];
  n_exp int;
  n_seen int;
begin
  foreach u in array array['00000000-0000-4000-a000-0000000008b1', '00000000-0000-4000-a000-0000000008b2',
                           '00000000-0000-4000-a000-0000000008b3', '00000000-0000-4000-a000-0000000008b4',
                           '00000000-0000-4000-a000-0000000008b5', '00000000-0000-4000-a000-0000000008b7']::uuid[] loop
    execute 'reset role';
    perform set_config('request.jwt.claims', json_build_object('sub', u, 'aal', 'aal1')::text, true);
    -- The old rule, row by row (the database owner reads every row, the functions decide).
    select coalesce(array_agg(t.id order by t.id), '{}') into expected from public.tasks t
    where t.id::text like '00000000-0000-4000-f000-0000000008f%'
      and (t.deleted_at is null or app.has_perm('tasks', 'delete', t.brand_id))
      and app.task_row_visible(t.id, t.owner_id, t.created_by, t.brand_id, 'view');
    select coalesce(array_agg(t.id order by t.id), '{}') into live from public.tasks t
    where t.id = any (expected) and t.deleted_at is null;
    select count(*) into n_exp from public.task_time_entries e
    where e.task_id::text like '00000000-0000-4000-f000-0000000008f%'
      and (e.profile_id = u or e.task_id = any (live));

    execute 'set local role authenticated';
    select coalesce(array_agg(t.id order by t.id), '{}') into seen from public.tasks t
    where t.id::text like '00000000-0000-4000-f000-0000000008f%';
    assert seen = expected, format('FAIL 1a: tasks for %s: %s, expected %s', u, seen, expected);

    select coalesce(array_agg(distinct l.task_id order by l.task_id), '{}') into seen from public.task_day_logs l
    where l.task_id::text like '00000000-0000-4000-f000-0000000008f%';
    assert seen = live, format('FAIL 1b: day logs for %s: %s, expected %s', u, seen, live);

    select coalesce(array_agg(distinct a.task_id order by a.task_id), '{}') into seen from public.task_assignees a
    where a.task_id::text like '00000000-0000-4000-f000-0000000008f%';
    assert seen = array(select x from unnest(live) x
                        where x in ('00000000-0000-4000-f000-0000000008f2', '00000000-0000-4000-f000-0000000008f4') order by x),
      format('FAIL 1c: assignees for %s: %s', u, seen);

    select coalesce(array_agg(distinct c.task_id order by c.task_id), '{}') into seen from public.task_comments c
    where c.task_id::text like '00000000-0000-4000-f000-0000000008f%';
    assert seen = live, format('FAIL 1d: comments for %s: %s, expected %s', u, seen, live);

    select coalesce(array_agg(distinct a.task_id order by a.task_id), '{}') into seen from public.task_activity a
    where a.task_id::text like '00000000-0000-4000-f000-0000000008f%';
    assert seen = live, format('FAIL 1e: history for %s: %s, expected %s', u, seen, live);

    select count(*) into n_seen from public.task_time_entries e
    where e.task_id::text like '00000000-0000-4000-f000-0000000008f%';
    assert n_seen = n_exp, format('FAIL 1f: timer entries for %s: %s, expected %s', u, n_seen, n_exp);
  end loop;
  execute 'reset role';
end $$;

-- ---------- 2. spot checks of the expected sets (so test 1 cannot pass on two wrong answers) ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000008b1","aal":"aal1"}';
do $$ begin
  -- A: own, assigned, created; not C's or the deleted one.
  assert (select count(*) from public.tasks where id::text like '00000000-0000-4000-f000-0000000008f%') = 3, 'FAIL 2a: employee A sees 3';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000008b4","aal":"aal1"}';
do $$ begin
  -- Manager of A: A's tasks (owner, assigned) — not the one A only created, nor C's; deleted only with delete rights.
  assert exists (select 1 from public.tasks where id = '00000000-0000-4000-f000-0000000008f1'), 'FAIL 2b: manager sees A''s task';
  assert exists (select 1 from public.tasks where id = '00000000-0000-4000-f000-0000000008f2'), 'FAIL 2c: manager sees task A is on';
  assert not exists (select 1 from public.tasks where id = '00000000-0000-4000-f000-0000000008f6'), 'FAIL 2d: manager does not see C''s task';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000008b5","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.tasks where id::text like '00000000-0000-4000-f000-0000000008f%') = 0, 'FAIL 2e: Midwest staff see no tasks';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000008b7","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.tasks where id::text like '00000000-0000-4000-f000-0000000008f%') = 6, 'FAIL 2f: Super Admin sees all, deleted too';
end $$;
reset role;

select 'ALL TASKS RLS SPEED TESTS PASSED' as result;
rollback;
