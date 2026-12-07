-- =============================================================================
-- Fast read policies (migration 202612070015_platform_rls_speed): for every kind of user, the rows each policy shows
-- must be exactly the rows the old per-row rule (has_perm / project_row_visible / project_visible /
-- late_work_visible) allows. Runs over the data in the database (on dev: the imported clients, domains, projects,
-- deliverables, late work) plus the fixtures below. One transaction, rolled back. Run: npm run db:test.
-- =============================================================================
begin;

-- u1 WebStix employee, u2 WebStix manager (leads u1), u3 Midwest staff (one market), u4 Midwest manager,
-- u5 WebStix client user (of a client with a project), u6 Super Admin
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000010a1', 'v-emp@test.local',     '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000010a2', 'v-manager@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000010a3', 'v-mwstaff@test.local', '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000010a4', 'v-mwmgr@test.local',   '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000010a5', 'v-client@test.local',  '{"kind":"client","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000010a6', 'v-super@test.local',   '{"kind":"staff","brand_id":"webstix"}');
update public.profiles set status = 'active' where email like 'v-%@test.local';
update public.module_brands set enabled = true where module_id in ('clients', 'domains', 'services', 'projects');
update public.module_brands set enabled = (brand_id = 'webstix') where module_id = 'tasks';

insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000010a1', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000010a2', 'webstix', 'manager'),
             ('00000000-0000-4000-a000-0000000010a3', 'midwest', 'midwest_staff'),
             ('00000000-0000-4000-a000-0000000010a4', 'midwest', 'midwest_manager'),
             ('00000000-0000-4000-a000-0000000010a5', 'webstix', 'client_user'),
             ('00000000-0000-4000-a000-0000000010a6', 'webstix', 'super_admin')) p(id, brand, key)
  on r.brand_id = p.brand and r.key = p.key;

-- Midwest staff work in one market (the one with the most clients, if any).
insert into public.profile_markets (profile_id, market_id)
select '00000000-0000-4000-a000-0000000010a3', m.id from public.markets m
where m.brand_id = 'midwest'
order by (select count(*) from public.organizations o where o.market_id = m.id) desc limit 1;

-- The employee: a client project of their own, a member of another, and the owner of a task on a third.
insert into public.organizations (id, brand_id, name) values ('00000000-0000-4000-c000-0000000010c1', 'webstix', 'V Client');
update public.profiles set organization_id = '00000000-0000-4000-c000-0000000010c1' where id = '00000000-0000-4000-a000-0000000010a5';
insert into public.projects (id, name, type, organization_id, created_by) values
  ('00000000-0000-4000-b000-0000000010b1', 'V own', 'website_regular', '00000000-0000-4000-c000-0000000010c1', '00000000-0000-4000-a000-0000000010a1'),
  ('00000000-0000-4000-b000-0000000010b2', 'V member', 'website_regular', '00000000-0000-4000-c000-0000000010c1', null),
  ('00000000-0000-4000-b000-0000000010b3', 'V task', 'internal', null, null),
  ('00000000-0000-4000-b000-0000000010b4', 'V hidden', 'website_regular', '00000000-0000-4000-c000-0000000010c1', null);
insert into public.project_members (project_id, profile_id) values
  ('00000000-0000-4000-b000-0000000010b2', '00000000-0000-4000-a000-0000000010a1');
insert into public.deliverables (project_id, name, visibility)
select p.id, 'V ' || v, v from public.projects p cross join (values ('client'), ('team')) x(v)
where p.id::text like '00000000-0000-4000-b000-0000000010b%';
insert into public.tasks (name, kind, internal_project_id, owner_id, project_id)
values ('V task', 'internal', (select id from public.internal_projects limit 1), '00000000-0000-4000-a000-0000000010a1',
        '00000000-0000-4000-b000-0000000010b3');
insert into public.teams (id, brand_id, name) values ('00000000-0000-4000-e000-0000000010e1', 'webstix', 'V team');
insert into public.team_members (team_id, profile_id, is_lead) values
  ('00000000-0000-4000-e000-0000000010e1', '00000000-0000-4000-a000-0000000010a2', true),
  ('00000000-0000-4000-e000-0000000010e1', '00000000-0000-4000-a000-0000000010a1', false);
insert into public.late_work_sessions (profile_id, estimated_minutes, status, ended_at)
values ('00000000-0000-4000-a000-0000000010a1', 60, 'completed', now());
insert into public.late_work_items (session_id, title)
select id, 'V item' from public.late_work_sessions where profile_id = '00000000-0000-4000-a000-0000000010a1';

-- ---------- 1. new policy = old rule, per user and table ----------
do $$
declare
  u uuid;
  t text;
  old_rule text;
  expected text;
  seen text;
  rules constant text[][] := array[
    ['organizations', $r$((deleted_at is null) or app.has_perm('clients','delete',brand_id,market_id)) and app.has_perm('clients','view',brand_id,market_id) and (app.is_staff() or id = app.my_organization())$r$],
    ['domains', $r$((deleted_at is null) or app.has_perm('domains','delete',brand_id,market_id)) and app.has_perm('domains','view',brand_id,market_id) and (app.is_staff() or organization_id = app.my_organization())$r$],
    ['client_services', $r$((deleted_at is null) or app.has_perm('services','delete',brand_id,market_id)) and app.has_perm('services','view',brand_id,market_id) and (app.is_staff() or organization_id = app.my_organization())$r$],
    ['services', $r$app.has_perm('services','view')$r$],
    ['projects', $r$((deleted_at is null) or (app.is_staff() and app.has_perm('projects','delete',brand_id,market_id))) and app.project_row_visible(id, organization_id, type, brand_id, market_id, created_by, 'view')$r$],
    ['deliverables', $r$((deleted_at is null) or app.is_staff()) and (app.is_staff() or visibility = 'client') and app.project_visible(project_id, 'view')$r$],
    ['project_members', $r$app.project_visible(project_id, 'view')$r$],
    ['project_stages', $r$app.has_perm('projects','view',brand_id)$r$],
    ['project_statuses', $r$app.has_perm('projects','view',brand_id)$r$],
    ['task_categories', $r$app.has_perm('tasks','view')$r$],
    ['late_work_sessions', $r$app.late_work_visible(profile_id)$r$],
    ['late_work_items', $r$app.late_session_visible(session_id)$r$]];
  i int;
begin
  foreach u in array array['00000000-0000-4000-a000-0000000010a1', '00000000-0000-4000-a000-0000000010a2',
                           '00000000-0000-4000-a000-0000000010a3', '00000000-0000-4000-a000-0000000010a4',
                           '00000000-0000-4000-a000-0000000010a5', '00000000-0000-4000-a000-0000000010a6']::uuid[] loop
    for i in 1 .. array_length(rules, 1) loop
      t := rules[i][1];
      old_rule := rules[i][2];
      execute 'reset role';
      perform set_config('request.jwt.claims', json_build_object('sub', u, 'aal', 'aal1')::text, true);
      -- project_members has no id column: compare (project, person, contact).
      execute format('select count(*) || '':'' || coalesce(md5(string_agg(%s, '','' order by %s)), '''') from public.%I where %s',
        case when t = 'project_members' then 'project_id::text || coalesce(profile_id::text, contact_id::text)' else 'id::text' end,
        case when t = 'project_members' then 'project_id::text || coalesce(profile_id::text, contact_id::text)' else 'id::text' end,
        t, old_rule) into expected;
      execute 'set local role authenticated';
      execute format('select count(*) || '':'' || coalesce(md5(string_agg(%s, '','' order by %s)), '''') from public.%I',
        case when t = 'project_members' then 'project_id::text || coalesce(profile_id::text, contact_id::text)' else 'id::text' end,
        case when t = 'project_members' then 'project_id::text || coalesce(profile_id::text, contact_id::text)' else 'id::text' end,
        t) into seen;
      assert seen = expected, format('FAIL 1: %s for %s: %s, old rule %s', t, u, seen, expected);
    end loop;
  end loop;
  execute 'reset role';
end $$;

-- ---------- 2. spot checks of the expected sets ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000010a1","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.projects where id::text like '00000000-0000-4000-b000-0000000010b%') = 3,
    'FAIL 2a: employee sees own, member and task projects, not the hidden one';
  assert (select count(*) from public.late_work_items where title = 'V item') = 1, 'FAIL 2b: employee sees own late-work items';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000010a2","aal":"aal1"}';
do $$ begin
  assert exists (select 1 from public.projects where id = '00000000-0000-4000-b000-0000000010b2'), 'FAIL 2c: manager sees team member''s project';
  assert (select count(*) from public.late_work_sessions where profile_id = '00000000-0000-4000-a000-0000000010a1') = 1,
    'FAIL 2d: manager sees team late work';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000010a5","aal":"aal1"}';
do $$ begin
  assert not exists (select 1 from public.organizations where id <> '00000000-0000-4000-c000-0000000010c1'),
    'FAIL 2e: client sees no other client';
  assert not exists (select 1 from public.deliverables where visibility = 'team'), 'FAIL 2f: client sees no team deliverables';
  assert not exists (select 1 from public.projects where id = '00000000-0000-4000-b000-0000000010b3'), 'FAIL 2g: client sees no internal project';
end $$;
reset role;

select 'ALL RLS SPEED TESTS PASSED' as result;
rollback;
