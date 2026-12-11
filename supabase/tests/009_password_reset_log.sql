-- =============================================================================
-- Set password log: only people who can read the audit log see it; nobody writes it from the browser.
-- One transaction, rolled back. Run: npm run db:test.
-- =============================================================================
begin;

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000000e1', 'pw-super@test.local',    '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000e2', 'pw-employee@test.local', '{"kind":"staff","brand_id":"webstix"}');
update public.profiles set status = 'active' where email like 'pw-%@test.local';
update public.module_brands set enabled = (brand_id = 'webstix') where module_id = 'admin';
insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000000e1', 'super_admin'),
             ('00000000-0000-4000-a000-0000000000e2', 'employee')) p(id, key)
  on r.brand_id = 'webstix' and r.key = p.key;

insert into public.password_reset_log (brand_id, actor_id, target_id)
values ('webstix', '00000000-0000-4000-a000-0000000000e1', '00000000-0000-4000-a000-0000000000e2');

set local role authenticated;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e1","aal":"aal1"}';
do $$ begin
  -- Only this test's rows: dev also holds real ones.
  assert (select count(*) from public.password_reset_log where target_id = '00000000-0000-4000-a000-0000000000e2') = 1, 'FAIL 1a: Super Admin cannot read the log';
  begin
    insert into public.password_reset_log (brand_id, actor_id, target_id)
    values ('webstix', '00000000-0000-4000-a000-0000000000e1', '00000000-0000-4000-a000-0000000000e2');
    raise exception 'FAIL 1b: browser wrote a log row';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000e2","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.password_reset_log) = 0, 'FAIL 2a: employee reads the log';
end $$;

reset role;
select 'ALL PASSWORD LOG TESTS PASSED' as result;
rollback;
