-- =============================================================================
-- Projects RLS tests: who sees a project (own / member / task / team / market / all), internal projects,
-- Midwest view-only, clients (own organization, client-visible only), approvals, the task link, hours.
-- One transaction, rolled back. Run: npm run db:test. Fixtures follow 003_tasks_rls.sql.
-- =============================================================================
begin;

-- p1 employee A, p2 employee B (member), p3 employee C (task only), p4 manager leading A, p5 Midwest staff (La Crosse),
-- p6 WebStix client of org 1, p7 Super Admin, p8 Midwest staff (Eau Claire)
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000000e1', 'pr-emp-a@test.local',  '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000e2', 'pr-emp-b@test.local',  '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000e3', 'pr-emp-c@test.local',  '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000e4', 'pr-manager@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000e5', 'pr-mw-lax@test.local', '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000000e6', 'pr-client@test.local', '{"kind":"client","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000e7', 'pr-super@test.local',  '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000e8', 'pr-mw-ec@test.local',  '{"kind":"staff","brand_id":"midwest"}');
update public.profiles set status = 'active' where email like 'pr-%@test.local';
update public.module_brands set enabled = true where module_id in ('projects', 'clients');
update public.module_brands set enabled = (brand_id = 'webstix') where module_id = 'tasks';

insert into public.teams (id, brand_id, name) values ('00000000-0000-4000-e000-0000000000e4', 'webstix', 'PR team');
insert into public.team_members (team_id, profile_id, is_lead) values
  ('00000000-0000-4000-e000-0000000000e4', '00000000-0000-4000-a000-0000000000e4', true),
  ('00000000-0000-4000-e000-0000000000e4', '00000000-0000-4000-a000-0000000000e1', false);

insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000000e1', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000000e2', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000000e3', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000000e4', 'webstix', 'manager'),
             ('00000000-0000-4000-a000-0000000000e5', 'midwest', 'midwest_staff'),
             ('00000000-0000-4000-a000-0000000000e6', 'webstix', 'client_user'),
             ('00000000-0000-4000-a000-0000000000e7', 'webstix', 'super_admin'),
             ('00000000-0000-4000-a000-0000000000e8', 'midwest', 'midwest_staff')) p(id, brand, key)
  on r.brand_id = p.brand and r.key = p.key;
insert into public.profile_markets (profile_id, market_id)
select '00000000-0000-4000-a000-0000000000e5', id from public.markets where code = 'mwf_la_crosse';
insert into public.profile_markets (profile_id, market_id)
select '00000000-0000-4000-a000-0000000000e8', id from public.markets where code = 'mwf_eau_claire';
-- The portal (P5) will grant clients projects.view; the policy itself limits them to their organization.
insert into public.role_permissions (role_id, module_id, action, scope)
select id, 'projects', 'view', 'all' from public.roles where brand_id = 'webstix' and key = 'client_user';

insert into public.organizations (id, brand_id, market_id, name) values
  ('00000000-0000-4000-c000-0000000000e1', 'webstix', null, 'PR Client One'),
  ('00000000-0000-4000-c000-0000000000e2', 'webstix', null, 'PR Client Two'),
  ('00000000-0000-4000-c000-0000000000e3', 'midwest', (select id from public.markets where code = 'mwf_la_crosse'), 'PR La Crosse Co');
update public.profiles set organization_id = '00000000-0000-4000-c000-0000000000e1'
 where id = '00000000-0000-4000-a000-0000000000e6';
insert into public.contacts (id, organization_id, first_name, last_name)
values ('00000000-0000-4000-c100-0000000000e1', '00000000-0000-4000-c000-0000000000e1', 'Pat', 'Client'),
       ('00000000-0000-4000-c100-0000000000e2', '00000000-0000-4000-c000-0000000000e2', 'Sam', 'Other');

-- ---------- 0. seeds ----------
do $$ begin
  assert (select count(*) from public.project_statuses where brand_id = 'webstix') = 5, 'FAIL 0a: 5 statuses';
  assert (select count(*) from public.project_statuses where brand_id = 'midwest' and is_default) = 1, 'FAIL 0b: Midwest default status';
  assert (select count(*) from public.project_stages where brand_id = 'webstix') = 9, 'FAIL 0c: 9 stages';
  assert (select count(*) from public.project_template_items i join public.project_templates t on t.id = i.template_id
          where t.name = 'Website (Next.js)' and i.needs_approval) = 3, 'FAIL 0d: 3 key approvals in the Next.js template';
end $$;

set local role authenticated;

-- ---------- 1. employee A creates a project from a template, adds B; makes an internal project ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e1","aal":"aal1"}';
do $$
declare n int;
begin
  insert into public.projects (id, name, type, organization_id)
  values ('00000000-0000-4000-b100-0000000000e1', 'PR Website', 'website_quick', '00000000-0000-4000-c000-0000000000e1');
  assert (select code like 'PR-%' from public.projects where id = '00000000-0000-4000-b100-0000000000e1'), 'FAIL 1a: code';
  assert (select s.name from public.projects p join public.project_statuses s on s.id = p.status_id
          where p.id = '00000000-0000-4000-b100-0000000000e1') = 'Yet to start', 'FAIL 1b: default status';
  n := public.project_apply_template('00000000-0000-4000-b100-0000000000e1',
         (select id from public.project_templates where brand_id = 'webstix' and name = 'Website (Next.js)'));
  assert n = 6, 'FAIL 1c: 6 deliverables from the template';
  insert into public.project_members (project_id, profile_id, is_owner) values
    ('00000000-0000-4000-b100-0000000000e1', '00000000-0000-4000-a000-0000000000e1', true),
    ('00000000-0000-4000-b100-0000000000e1', '00000000-0000-4000-a000-0000000000e2', false);
  insert into public.project_members (project_id, contact_id)
  values ('00000000-0000-4000-b100-0000000000e1', '00000000-0000-4000-c100-0000000000e1');
  begin
    insert into public.project_members (project_id, contact_id)
    values ('00000000-0000-4000-b100-0000000000e1', '00000000-0000-4000-c100-0000000000e2');
    raise exception 'FAIL 1d: added another client''s contact';
  exception when check_violation then null;
  end;
  -- one team-only deliverable
  update public.deliverables set visibility = 'team'
   where project_id = '00000000-0000-4000-b100-0000000000e1' and name = 'On-page SEO basics';
  insert into public.projects (id, name, type) values ('00000000-0000-4000-b100-0000000000e2', 'PR Internal', 'internal');
  begin
    insert into public.projects (name, type) values ('PR No client', 'website_quick');
    raise exception 'FAIL 1e: client project without a client';
  exception when check_violation then null;
  end;
  begin
    update public.projects set deleted_at = now() where id = '00000000-0000-4000-b100-0000000000e1';
    raise exception 'FAIL 1f: an employee soft-deleted a project';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ---------- 2. B (member) sees and edits; C sees nothing until they have a task on it ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e2","aal":"aal1"}';
do $$ begin
  assert exists (select 1 from public.projects where name = 'PR Website'), 'FAIL 2a: member sees the project';
  update public.projects set next_step_text = 'Send draft' where name = 'PR Website';
  assert found, 'FAIL 2b: member edits';
  assert not exists (select 1 from public.projects where name = 'PR Internal'), 'FAIL 2c: B does not see A''s internal project';
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e3","aal":"aal1"}';
do $$ begin
  assert not exists (select 1 from public.projects where name = 'PR Website'), 'FAIL 2d: C does not see it yet';
  assert not exists (select 1 from public.project_options where name like '% PR Website'), 'FAIL 2d2: nor in the picker';
  begin
    insert into public.tasks (name, kind, organization_id, project_id)
    values ('PR sneaky task', 'client', '00000000-0000-4000-c000-0000000000e1', '00000000-0000-4000-b100-0000000000e1');
    raise exception 'FAIL 2e: linked a task to a project C cannot see';
  exception when insufficient_privilege then null;
  end;
end $$;

-- A links a task for C to a deliverable (project is filled in from the deliverable) and C logs time.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e1","aal":"aal1"}';
do $$ begin
  insert into public.tasks (id, name, kind, organization_id, deliverable_id, owner_id)
  select '00000000-0000-4000-f000-0000000000e1', 'PR draft task', 'client', '00000000-0000-4000-c000-0000000000e1', d.id,
         '00000000-0000-4000-a000-0000000000e3'
  from public.deliverables d where d.project_id = '00000000-0000-4000-b100-0000000000e1' and d.name = 'First draft';
  assert (select project_id from public.tasks where id = '00000000-0000-4000-f000-0000000000e1')
         = '00000000-0000-4000-b100-0000000000e1', 'FAIL 2f: project taken from the deliverable';
  begin
    update public.tasks set organization_id = '00000000-0000-4000-c000-0000000000e2'
     where id = '00000000-0000-4000-f000-0000000000e1';
    raise exception 'FAIL 2g: moved a project task to another client';
  exception when check_violation then null;
  end;
  begin
    insert into public.tasks (name, kind, internal_project_id, project_id)
    values ('PR wrong', 'internal', (select id from public.internal_projects where name = 'Training'),
            '00000000-0000-4000-b100-0000000000e1');
    raise exception 'FAIL 2h: internal task on a client project';
  exception when check_violation then null;
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e3","aal":"aal1"}';
do $$ begin
  assert exists (select 1 from public.projects where name = 'PR Website'), 'FAIL 2i: C sees it through the task';
  update public.projects set name = 'PR hijack' where name = 'PR Website';
  assert not found, 'FAIL 2j: a task does not give edit';
  insert into public.task_day_logs (task_id, profile_id, work_date, actual_minutes)
  values ('00000000-0000-4000-f000-0000000000e1', '00000000-0000-4000-a000-0000000000e3', current_date, 90);
end $$;

-- ---------- 3. hours and progress (B sees everyone's time on the project) ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e2","aal":"aal1"}';
do $$
declare s record;
begin
  select * into s from public.project_summary(array['00000000-0000-4000-b100-0000000000e1'::uuid]);
  assert s.logged_minutes = 90, 'FAIL 3a: logged 90';
  assert s.estimate_minutes = 1080, 'FAIL 3b: estimate is the sum of deliverables';
  assert s.deliverables_total = 6 and s.deliverables_done = 0, 'FAIL 3c: progress counts';
  assert s.stage_id = (select id from public.project_stages where brand_id = 'webstix' and name = 'Information gathering'),
    'FAIL 3d: current stage';
  assert (select logged_minutes from public.deliverable_hours('00000000-0000-4000-b100-0000000000e1')
          where deliverable_id is not null) = 90, 'FAIL 3e: hours per deliverable';
  assert (select count(*) from public.project_activity where project_id = '00000000-0000-4000-b100-0000000000e1') >= 8,
    'FAIL 3f: activity logged';
end $$;

-- ---------- 4. approvals ----------
do $$
declare v uuid;
begin
  select id into v from public.deliverables where project_id = '00000000-0000-4000-b100-0000000000e1' and name = 'First draft';
  begin
    update public.deliverables set approval = 'approved' where id = v;
    raise exception 'FAIL 4a: approval set directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.deliverable_request_approval(
      (select id from public.deliverables where project_id = '00000000-0000-4000-b100-0000000000e1'
       and name = 'Client feedback and updates'));
    raise exception 'FAIL 4b: approval on a deliverable that does not need it';
  exception when check_violation then null;
  end;
  perform public.deliverable_request_approval(v);
  assert (select approval from public.deliverables where id = v) = 'requested', 'FAIL 4c: requested';
end $$;

-- the client sees their project, client-visible deliverables only, and approves
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e6","aal":"aal1"}';
do $$
declare v uuid;
begin
  assert (select count(*) from public.projects where name like 'PR %') = 1, 'FAIL 4d: client sees only their project';
  assert (select count(*) from public.deliverables where project_id = '00000000-0000-4000-b100-0000000000e1') = 5,
    'FAIL 4e: client sees client-visible deliverables only';
  assert not exists (select 1 from public.project_activity), 'FAIL 4f: client sees no activity';
  assert (select count(*) from public.deliverable_options where project_id = '00000000-0000-4000-b100-0000000000e1') = 5,
    'FAIL 4f2: picker view follows the same rules';
  assert (select count(*) from public.project_summary()) = 0, 'FAIL 4g: client gets no hours';
  select id into v from public.deliverables where project_id = '00000000-0000-4000-b100-0000000000e1' and name = 'First draft';
  insert into public.deliverable_comments (deliverable_id, body, visibility) values (v, 'Looks good', 'team');
  assert (select visibility from public.deliverable_comments where deliverable_id = v) = 'client', 'FAIL 4h: client comment is client-visible';
  begin
    perform public.deliverable_decide(v, 'changes_requested', '');
    raise exception 'FAIL 4i: changes without a note';
  exception when check_violation then null;
  end;
  perform public.deliverable_decide(v, 'approved');
  update public.deliverables set name = 'hacked' where id = v;
  assert not found, 'FAIL 4j: client edits a deliverable';
end $$;
reset role;
do $$ begin
  assert (select status = 'completed' and approval = 'approved' and approval_by = '00000000-0000-4000-a000-0000000000e6'
          from public.deliverables where project_id = '00000000-0000-4000-b100-0000000000e1' and name = 'First draft'),
    'FAIL 4k: approval recorded and deliverable completed';
end $$;
set local role authenticated;

-- staff team comment is hidden from the client
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e2","aal":"aal1"}';
insert into public.deliverable_comments (deliverable_id, body, visibility)
select id, 'Internal note', 'team' from public.deliverables
where project_id = '00000000-0000-4000-b100-0000000000e1' and name = 'First draft';
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e6","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.deliverable_comments) = 1, 'FAIL 4l: client does not see team comments';
end $$;

-- ---------- 5. manager sees the team's projects (A is in the team), and may soft delete ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e4","aal":"aal1"}';
do $$ begin
  assert exists (select 1 from public.projects where name = 'PR Website'), 'FAIL 5a: manager sees team project';
  assert exists (select 1 from public.projects where name = 'PR Internal'), 'FAIL 5b: manager sees team internal project';
  update public.projects set deleted_at = now() where name = 'PR Internal';
  assert found, 'FAIL 5c: manager soft deletes';
  update public.projects set deleted_at = null where name = 'PR Internal';
end $$;

-- ---------- 6. Midwest: market scope, view only, never WebStix or internal ----------
reset role;
insert into public.projects (id, name, type, organization_id, created_by)
values ('00000000-0000-4000-b100-0000000000e3', 'PR Midwest site', 'website_regular', '00000000-0000-4000-c000-0000000000e3',
        '00000000-0000-4000-a000-0000000000e7');
do $$ begin
  -- a WebStix template on a Midwest project: stages are matched by name in the Midwest brand
  assert public.project_apply_template('00000000-0000-4000-b100-0000000000e3',
           (select id from public.project_templates where brand_id = 'webstix' and name = 'Website (Regular)')) = 8,
    'FAIL 6f: template applied to a Midwest project';
  assert not exists (select 1 from public.deliverables d join public.project_stages s on s.id = d.stage_id
                     where d.project_id = '00000000-0000-4000-b100-0000000000e3' and s.brand_id <> 'midwest'),
    'FAIL 6g: stages from the Midwest brand';
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e5","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.projects where name like 'PR %') = 1, 'FAIL 6a: La Crosse staff see only their market';
  assert (select brand_id = 'midwest' and market_id is not null from public.projects where name = 'PR Midwest site'),
    'FAIL 6b: brand and market from the client';
  update public.projects set name = 'PR edited' where name = 'PR Midwest site';
  assert not found, 'FAIL 6c: Midwest staff only view';
  begin
    insert into public.projects (name, type, organization_id)
    values ('PR mw new', 'website_quick', '00000000-0000-4000-c000-0000000000e3');
    raise exception 'FAIL 6d: Midwest staff created a project';
  exception when insufficient_privilege then null;
  end;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e8","aal":"aal1"}';
do $$ begin
  assert not exists (select 1 from public.projects where name like 'PR %'), 'FAIL 6e: Eau Claire staff see nothing';
end $$;

-- ---------- 7. Super Admin sees all; settings need manage_settings ----------
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e7","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.projects where name like 'PR %') = 3, 'FAIL 7a: Super Admin sees all';
  insert into public.project_stages (brand_id, name) values ('webstix', 'PR stage');
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e4","aal":"aal1"}';
do $$ begin
  begin
    insert into public.project_stages (brand_id, name) values ('webstix', 'PR manager stage');
    raise exception 'FAIL 7b: a manager changed settings';
  exception when insufficient_privilege then null;
  end;
  delete from public.projects where name = 'PR Website';
  assert not found, 'FAIL 7c: only Super Admin hard deletes';
end $$;

-- 8. Imported comments: an old author kept by name (no author_id); people in the app cannot do the same.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e2","aal":"aal1"}';
do $$ begin
  begin
    insert into public.deliverable_comments (deliverable_id, author_id, legacy_author, body)
    select id, null, 'Someone else', 'Pretend' from public.deliverables
    where project_id = '00000000-0000-4000-b100-0000000000e1' and name = 'First draft';
    raise exception 'FAIL 8a: staff wrote a comment as someone else';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ declare v uuid; begin
  select id into v from public.deliverables where project_id = '00000000-0000-4000-b100-0000000000e1' and name = 'First draft';
  insert into public.deliverable_comments (deliverable_id, author_id, legacy_author, body) values (v, null, 'Old client', 'Imported');
  begin
    insert into public.deliverable_comments (deliverable_id, author_id, body) values (v, null, 'No author');
    raise exception 'FAIL 8b: a comment with no author at all';
  exception when check_violation then null;
  end;
end $$;

reset role;
select 'ALL PROJECTS TESTS PASSED' as result;
rollback;
