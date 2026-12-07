-- =============================================================================
-- Teams: who a lead sees (via app.is_my_team), several teams per person, inactive teams, who may edit teams.
-- One transaction, rolled back. Run: npm run db:test. Fixtures follow 003_tasks_rls.sql.
-- =============================================================================
begin;

-- d1 lead of team A, d2 lead of team B, d3 in both teams, d4 in team A only, d5 in team B only, d6 a Super Admin
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000000d1', 'tm-lead-a@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000d2', 'tm-lead-b@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000d3', 'tm-both@test.local',   '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000d4', 'tm-a-only@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000d5', 'tm-b-only@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000d6', 'tm-super@test.local',  '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000d7', 'tm-client@test.local', '{"kind":"client","brand_id":"webstix"}');
update public.profiles set status = 'active' where email like 'tm-%@test.local';
update public.module_brands set enabled = (brand_id = 'webstix') where module_id in ('tasks', 'admin');
insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000000d1', 'manager'),
             ('00000000-0000-4000-a000-0000000000d2', 'manager'),
             ('00000000-0000-4000-a000-0000000000d3', 'employee'),
             ('00000000-0000-4000-a000-0000000000d4', 'employee'),
             ('00000000-0000-4000-a000-0000000000d5', 'employee'),
             ('00000000-0000-4000-a000-0000000000d6', 'super_admin')) p(id, key)
  on r.brand_id = 'webstix' and r.key = p.key;

insert into public.teams (id, brand_id, name) values
  ('00000000-0000-4000-e000-0000000000a1', 'webstix', 'TM Team A'),
  ('00000000-0000-4000-e000-0000000000a2', 'webstix', 'TM Team B');
insert into public.team_members (team_id, profile_id, is_lead) values
  ('00000000-0000-4000-e000-0000000000a1', '00000000-0000-4000-a000-0000000000d1', true),
  ('00000000-0000-4000-e000-0000000000a1', '00000000-0000-4000-a000-0000000000d3', false),
  ('00000000-0000-4000-e000-0000000000a1', '00000000-0000-4000-a000-0000000000d4', false),
  ('00000000-0000-4000-e000-0000000000a2', '00000000-0000-4000-a000-0000000000d2', true),
  ('00000000-0000-4000-e000-0000000000a2', '00000000-0000-4000-a000-0000000000d3', false),
  ('00000000-0000-4000-e000-0000000000a2', '00000000-0000-4000-a000-0000000000d5', false);

-- One internal task each for d3, d4, d5.
insert into public.tasks (id, name, kind, internal_project_id, owner_id, created_by)
select v.id::uuid, v.name, 'internal', (select id from public.internal_projects where name = 'Training'), v.owner::uuid, v.owner::uuid
from (values ('00000000-0000-4000-f000-0000000000d3', 'TM task both', '00000000-0000-4000-a000-0000000000d3'),
             ('00000000-0000-4000-f000-0000000000d4', 'TM task A', '00000000-0000-4000-a000-0000000000d4'),
             ('00000000-0000-4000-f000-0000000000d5', 'TM task B', '00000000-0000-4000-a000-0000000000d5')) v(id, name, owner);

do $$ begin
  begin
    insert into public.team_members (team_id, profile_id)
    values ('00000000-0000-4000-e000-0000000000a1', '00000000-0000-4000-a000-0000000000d7');
    raise exception 'FAIL 0a: a client joined a staff team';
  exception when check_violation then null;
  end;
  assert (select brand_id from public.team_members where profile_id = '00000000-0000-4000-a000-0000000000d4') = 'webstix',
    'FAIL 0b: brand copied from the team';
end $$;

set local role authenticated;

-- ---------- 1. lead A sees team A (d3, d4), not d5 ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000d1","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.my_team()) = 2, 'FAIL 1a: lead A has 2 people';
  assert exists (select 1 from public.tasks where name = 'TM task A'), 'FAIL 1b: lead A sees a member''s task';
  assert exists (select 1 from public.tasks where name = 'TM task both'), 'FAIL 1c: lead A sees the shared member';
  assert not exists (select 1 from public.tasks where name = 'TM task B'), 'FAIL 1d: lead A does not see team B';
  assert (select count(*) from public.teams where name like 'TM %') = 2, 'FAIL 1e: staff can read teams';
  begin
    insert into public.teams (brand_id, name) values ('webstix', 'TM sneaky');
    raise exception 'FAIL 1f: a manager created a team';
  exception when insufficient_privilege then null;
  end;
  update public.team_members set is_lead = true where profile_id = '00000000-0000-4000-a000-0000000000d4';
  assert not found, 'FAIL 1g: a manager changed team members';
end $$;

-- ---------- 2. lead B sees the shared member too ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000d2","aal":"aal1"}';
do $$ begin
  assert exists (select 1 from public.tasks where name = 'TM task both'), 'FAIL 2a: lead B sees the shared member';
  assert exists (select 1 from public.tasks where name = 'TM task B'), 'FAIL 2b: lead B sees their member';
  assert not exists (select 1 from public.tasks where name = 'TM task A'), 'FAIL 2c: lead B does not see team A only';
end $$;

-- ---------- 3. a plain member does not see teammates ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000d3","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.my_team()) = 0, 'FAIL 3a: a member leads nobody';
  assert not exists (select 1 from public.tasks where name in ('TM task A', 'TM task B')), 'FAIL 3b: member sees teammates';
end $$;

-- ---------- 4. Super Admin manages teams; an inactive team grants nothing ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000d6","aal":"aal1"}';
do $$ begin
  insert into public.teams (brand_id, name) values ('webstix', 'TM New');
  update public.teams set is_active = false where id = '00000000-0000-4000-e000-0000000000a1';
  assert found, 'FAIL 4a: Super Admin edits a team';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000d1","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.my_team()) = 0, 'FAIL 4b: inactive team gives no team';
  assert not exists (select 1 from public.tasks where name = 'TM task A'), 'FAIL 4c: inactive team hides tasks';
end $$;

-- ---------- 5. clients cannot read teams ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000d7","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.teams) = 0, 'FAIL 5a: client reads teams';
end $$;

reset role;
select 'ALL TEAMS TESTS PASSED' as result;
rollback;
