-- =============================================================================
-- Tasks & Time RLS tests: visibility (involved + team), billable guard, timer, day logs,
-- overrun, recurrence, late work, Midwest isolation. One transaction, rolled back.
-- Run: npm run db:test. Pattern: see 001_platform_rls.sql
-- =============================================================================
begin;

-- ---------- fixtures (as owner) ----------
-- b1 employee A, b2 employee B, b3 employee C (unrelated), b4 manager of A, b5 Midwest staff, b6 WebStix client
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000000b1', 't-emp-a@test.local',   '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000b2', 't-emp-b@test.local',   '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000b3', 't-emp-c@test.local',   '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000b4', 't-manager@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000b5', 't-mwstaff@test.local', '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000000b6', 't-client@test.local',  '{"kind":"client","brand_id":"webstix"}');
update public.profiles set status = 'active', timezone = 'America/Chicago' where email like 't-%@test.local';
-- b4 leads a team with A in it (teams decide "my team").
insert into public.teams (id, brand_id, name) values ('00000000-0000-4000-e000-0000000000b4', 'webstix', 'T team');
insert into public.team_members (team_id, profile_id, is_lead) values
  ('00000000-0000-4000-e000-0000000000b4', '00000000-0000-4000-a000-0000000000b4', true),
  ('00000000-0000-4000-e000-0000000000b4', '00000000-0000-4000-a000-0000000000b1', false);

update public.module_brands set enabled = (brand_id = 'webstix') where module_id = 'tasks';
update public.module_brands set enabled = true where module_id in ('clients', 'domains', 'services');

insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000000b1', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000000b2', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000000b3', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000000b4', 'webstix', 'manager'),
             ('00000000-0000-4000-a000-0000000000b5', 'midwest', 'midwest_staff'),
             ('00000000-0000-4000-a000-0000000000b6', 'webstix', 'client_user')) p(id, brand, key)
  on r.brand_id = p.brand and r.key = p.key;

insert into public.organizations (id, brand_id, name) values
  ('00000000-0000-4000-c000-0000000000f1', 'webstix', 'T Test Client'),
  ('00000000-0000-4000-c000-0000000000f2', 'webstix', 'T Other Client');
insert into public.domains (id, organization_id, name) values
  ('00000000-0000-4000-d000-0000000000f1', '00000000-0000-4000-c000-0000000000f1', 't-client.test'),
  ('00000000-0000-4000-d000-0000000000f2', '00000000-0000-4000-c000-0000000000f2', 't-other.test');

-- ---------- 1. module registration, lists, settings ----------
do $$ begin
  assert (select enabled from public.module_brands where module_id = 'tasks' and brand_id = 'webstix'), 'FAIL 1a: tasks on for WebStix';
  assert not (select enabled from public.module_brands where module_id = 'tasks' and brand_id = 'midwest'), 'FAIL 1b: tasks off for Midwest';
  assert (select count(*) from public.task_categories) >= 17, 'FAIL 1c: categories seeded';
  -- Staff may remove internal projects in Settings, so only check the list was seeded at all.
  assert (select count(*) from public.internal_projects) >= 1, 'FAIL 1d: internal projects seeded';
  assert (app.setting('tasks', 'daily_capacity_minutes', 'webstix'))::int = 480, 'FAIL 1e: capacity setting';
  assert (select count(*) from cron.job where jobname in ('tasks-timer-auto-stop', 'tasks-recur')) = 2, 'FAIL 1f: cron jobs';
end $$;

-- ---------- 2. employee A creates a client task for B; an internal task for themselves ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b1","aal":"aal1"}';
do $$
declare v uuid;
begin
  insert into public.tasks (id, name, kind, organization_id, domain_id, owner_id, billable_minutes, scheduled_on)
  values ('00000000-0000-4000-f000-000000000001', 'T client task', 'client', '00000000-0000-4000-c000-0000000000f1',
          '00000000-0000-4000-d000-0000000000f1', '00000000-0000-4000-a000-0000000000b2', 90, current_date);
  insert into public.task_assignees (task_id, profile_id)
  values ('00000000-0000-4000-f000-000000000001', '00000000-0000-4000-a000-0000000000b2');
  assert (select billable_minutes from public.tasks where id = '00000000-0000-4000-f000-000000000001') = 0,
    'FAIL 2a: employee billable on create is dropped';
  assert (select code from public.tasks where id = '00000000-0000-4000-f000-000000000001') like 'WO-%', 'FAIL 2b: code';
  assert (select brand_id from public.tasks where id = '00000000-0000-4000-f000-000000000001') = 'webstix', 'FAIL 2c: brand';

  select id into v from public.internal_projects where name = 'Training';
  insert into public.tasks (id, name, kind, internal_project_id)
  values ('00000000-0000-4000-f000-000000000002', 'T internal task', 'internal', v);
  assert (select owner_id from public.tasks where id = '00000000-0000-4000-f000-000000000002')
         = '00000000-0000-4000-a000-0000000000b1', 'FAIL 2d: owner defaults to me';

  begin
    insert into public.tasks (name, kind, organization_id, domain_id)
    values ('T bad domain', 'client', '00000000-0000-4000-c000-0000000000f1', '00000000-0000-4000-d000-0000000000f2');
    raise exception 'FAIL 2e: domain of another client accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.tasks (name, kind, organization_id, internal_project_id)
    values ('T both links', 'client', '00000000-0000-4000-c000-0000000000f1', v);
    raise exception 'FAIL 2f: client + internal project accepted';
  exception when check_violation then null;
  end;
  -- A created it, so A still sees it (owner is B).
  assert (select count(*) from public.tasks where id = '00000000-0000-4000-f000-000000000001') = 1, 'FAIL 2g: creator sees';
  -- A can't set billable.
  begin
    update public.tasks set billable_minutes = 60 where id = '00000000-0000-4000-f000-000000000001';
    raise exception 'FAIL 2h: employee changed billable';
  exception when insufficient_privilege then null;
  end;
  -- A can't delete (soft) a task.
  begin
    update public.tasks set deleted_at = now() where id = '00000000-0000-4000-f000-000000000002';
    raise exception 'FAIL 2i: employee soft-deleted';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ---------- 3. B (owner + assignee) sees and edits; C sees nothing ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b2","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.tasks where name like 'T %') = 1, 'FAIL 3a: B sees only the client task';
  update public.tasks set description = 'B was here' where id = '00000000-0000-4000-f000-000000000001';
  assert (select description from public.tasks where id = '00000000-0000-4000-f000-000000000001') = 'B was here', 'FAIL 3b: B edits';
  insert into public.task_comments (task_id, body) values ('00000000-0000-4000-f000-000000000001', 'Hello');
  insert into public.task_day_logs (task_id, work_date, planned_minutes)
  values ('00000000-0000-4000-f000-000000000001', current_date, 60);
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b3","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.tasks where name like 'T %') = 0, 'FAIL 3c: unrelated employee sees nothing';
  assert (select count(*) from public.task_comments where task_id = '00000000-0000-4000-f000-000000000001') = 0, 'FAIL 3d: comments hidden';
  assert (select count(*) from public.task_day_logs where task_id = '00000000-0000-4000-f000-000000000001') = 0, 'FAIL 3e: day logs hidden';
  assert (select count(*) from public.task_activity where task_id = '00000000-0000-4000-f000-000000000001') = 0, 'FAIL 3f: activity hidden';
  update public.tasks set name = 'hacked' where id = '00000000-0000-4000-f000-000000000001';
  begin
    perform public.tasks_timer_start('00000000-0000-4000-f000-000000000001');
    raise exception 'FAIL 3g: timer on an invisible task';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.task_day_logs (task_id, work_date, actual_minutes)
    values ('00000000-0000-4000-f000-000000000001', current_date, 30);
    raise exception 'FAIL 3h: day log on an invisible task';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ---------- 4. the manager sees A's tasks (team) and sets billable ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b4","aal":"aal1"}';
do $$ begin
  -- Task 1 is owned/assigned to B (not on the team) but created by A: only A's own tasks are team tasks.
  assert (select count(*) from public.tasks where id = '00000000-0000-4000-f000-000000000002') = 1, 'FAIL 4a: manager sees A''s task';
  assert (select count(*) from public.tasks where id = '00000000-0000-4000-f000-000000000001') = 0, 'FAIL 4b: manager does not see B''s task';
  update public.tasks set billable_minutes = 150 where id = '00000000-0000-4000-f000-000000000002';
  assert (select billable_set_by from public.tasks where id = '00000000-0000-4000-f000-000000000002')
         = '00000000-0000-4000-a000-0000000000b4', 'FAIL 4c: billable set by recorded';
end $$;

-- ---------- 5. A's timer: one running per person; stop writes the day log ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b1","aal":"aal1"}';
do $$
declare v_today date := (now() at time zone 'America/Chicago')::date;
begin
  perform public.tasks_timer_start('00000000-0000-4000-f000-000000000002');
  assert (select status from public.tasks where id = '00000000-0000-4000-f000-000000000002') = 'in_progress',
    'FAIL 5a: starting the timer moves the task to in progress';
  perform public.tasks_timer_start('00000000-0000-4000-f000-000000000001');
  assert (select count(*) from public.task_time_entries where profile_id = auth.uid() and ended_at is null) = 1,
    'FAIL 5b: one running timer';
  -- Pretend the running timer started 200 minutes ago (as owner), then stop it.
  reset role;
  update public.task_time_entries set started_at = now() - interval '200 minutes'
   where profile_id = '00000000-0000-4000-a000-0000000000b1' and ended_at is null;
  set local role authenticated;
  assert public.tasks_timer_stop() = 200, 'FAIL 5c: stop returns minutes';
  assert (select actual_minutes from public.task_day_logs
          where task_id = '00000000-0000-4000-f000-000000000001' and profile_id = auth.uid()
            and work_date = ((now() - interval '200 minutes') at time zone 'America/Chicago')::date) = 200,
    'FAIL 5d: day log actual in the user''s timezone';
  assert exists (select 1 from public.task_activity where task_id = '00000000-0000-4000-f000-000000000001'
                 and event = 'time_logged' and to_value ->> 'source' = 'timer'), 'FAIL 5e: activity says timer';
  -- Manual fix of own day.
  insert into public.task_day_logs (task_id, work_date, actual_minutes)
  values ('00000000-0000-4000-f000-000000000002', v_today, 120), ('00000000-0000-4000-f000-000000000002', v_today - 1, 60)
  on conflict (task_id, profile_id, work_date) do update set actual_minutes = excluded.actual_minutes;
  -- Time entries are written only by the timer.
  begin
    insert into public.task_time_entries (task_id, profile_id) values ('00000000-0000-4000-f000-000000000002', auth.uid());
    raise exception 'FAIL 5f: direct time entry insert';
  exception when insufficient_privilege then null;
  end;
  -- A can't write B's day log.
  begin
    insert into public.task_day_logs (task_id, profile_id, work_date, actual_minutes)
    values ('00000000-0000-4000-f000-000000000001', '00000000-0000-4000-a000-0000000000b2', v_today - 2, 30);
    raise exception 'FAIL 5g: wrote someone else''s day log';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ---------- 6. overrun: billable 150, logged 120 + 60 = 180 → overrun 30 ----------
do $$ begin
  assert (select row(total_minutes, within_billable_minutes, overrun_minutes)::text from public.task_time_summary
          where task_id = '00000000-0000-4000-f000-000000000002') = '(180,150,30)', 'FAIL 6a: overrun maths';
  assert (select overrun_minutes from public.task_time_summary where task_id = '00000000-0000-4000-f000-000000000001') = 0,
    'FAIL 6b: no overrun until billable is set';
end $$;

-- ---------- 7. the manager corrects A's day log; cannot touch B's ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b4","aal":"aal1"}';
do $$ begin
  update public.task_day_logs set actual_minutes = 90
   where task_id = '00000000-0000-4000-f000-000000000002' and profile_id = '00000000-0000-4000-a000-0000000000b1'
     and work_date = (now() at time zone 'America/Chicago')::date - 1;
  assert (select sum(actual_minutes) from public.task_day_logs where task_id = '00000000-0000-4000-f000-000000000002') = 210,
    'FAIL 7a: manager corrected the team''s day';
end $$;

-- ---------- 8. auto-stop and recurrence (system jobs, as owner) ----------
reset role;
do $$
declare v_parent uuid := '00000000-0000-4000-f000-000000000002';
begin
  insert into public.task_time_entries (task_id, profile_id, started_at)
  values (v_parent, '00000000-0000-4000-a000-0000000000b1', now() - interval '13 hours');
  assert app.timer_auto_stop() >= 1, 'FAIL 8a: auto-stop ran';
  assert (select auto_stopped and minutes between 1 and 720 from public.task_time_entries
          where profile_id = '00000000-0000-4000-a000-0000000000b1' and started_at < now() - interval '12 hours'),
    'FAIL 8b: stopped at the cut-off, at most 12 h';

  update public.tasks set recurrence = 'weekly', scheduled_on = current_date - 7 where id = v_parent;
  assert (select recurrence_next_on from public.tasks where id = v_parent) = current_date, 'FAIL 8c: next occurrence';
  assert app.tasks_recur() >= 1, 'FAIL 8d: recur ran';
  assert (select count(*) from public.tasks where recurrence_parent_id = v_parent and scheduled_on = current_date) = 1,
    'FAIL 8e: copy created for today';
  assert (select recurrence_next_on from public.tasks where id = v_parent) = current_date + 7, 'FAIL 8f: series moved on';
end $$;

-- ---------- 9. late work: own rows; manager sees the team's ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b1","aal":"aal1"}';
do $$
declare v uuid;
begin
  insert into public.late_work_sessions (estimated_minutes, note) values (90, 'Release') returning id into v;
  insert into public.late_work_items (session_id, title, task_id) values (v, 'Finish it', '00000000-0000-4000-f000-000000000002');
  begin
    insert into public.late_work_sessions (estimated_minutes) values (30);
    raise exception 'FAIL 9a: two active sessions';
  exception when unique_violation then null;
  end;
  begin
    insert into public.late_work_sessions (profile_id, estimated_minutes) values ('00000000-0000-4000-a000-0000000000b2', 30);
    raise exception 'FAIL 9b: session for someone else';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b4","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.late_work_sessions where profile_id = '00000000-0000-4000-a000-0000000000b1') = 1,
    'FAIL 9c: manager sees the team''s session';
  assert (select count(*) from public.late_work_items where title = 'Finish it') = 1, 'FAIL 9d: and its items';
  update public.late_work_items set done = true where title = 'Finish it';
  reset role;
  assert not (select done from public.late_work_items where title = 'Finish it'), 'FAIL 9e: manager cannot tick A''s items';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b3","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.late_work_sessions where note = 'Release') = 0, 'FAIL 9f: others see nothing';
end $$;

-- ---------- 10. Midwest staff and a WebStix client see nothing ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b5","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.tasks) = 0, 'FAIL 10a: Midwest staff see no tasks';
  assert (select count(*) from public.task_types) = 0, 'FAIL 10b: Midwest staff see no lists';
  begin
    insert into public.tasks (name, kind, internal_project_id) values ('T mw', 'internal', (select id from public.internal_projects limit 1));
    raise exception 'FAIL 10c: Midwest staff created a task';
  exception when insufficient_privilege or not_null_violation or check_violation then null;
  end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b6","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.tasks) = 0, 'FAIL 10d: client sees no tasks';
  assert (select count(*) from public.task_time_summary) = 0, 'FAIL 10e: client sees no summary';
end $$;

-- ---------- 11. soft delete: manager deletes A's task; A no longer sees it ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b4","aal":"aal1"}';
do $$ begin
  update public.tasks set deleted_at = now() where id = '00000000-0000-4000-f000-000000000002';
  assert (select count(*) from public.tasks where id = '00000000-0000-4000-f000-000000000002') = 1,
    'FAIL 11a: manager (delete right) still sees the deleted task';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000b1","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.tasks where id = '00000000-0000-4000-f000-000000000002') = 0, 'FAIL 11b: hidden from A';
  assert (select count(*) from public.task_day_logs where task_id = '00000000-0000-4000-f000-000000000002') = 0,
    'FAIL 11c: its day logs are hidden too';
end $$;

reset role;

select 'ALL TASKS RLS TESTS PASSED' as result;
rollback;
