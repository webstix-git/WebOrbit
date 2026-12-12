-- =============================================================================
-- Platform RLS tests. Runs inside one transaction and rolls back: no data is left.
-- Run: npm run db:test   (see docs/engineering/database.md)
-- Pattern: set up as the database owner, then `set local role authenticated`
-- plus request.jwt.claims to act as a user, assert with DO blocks, `reset role`.
-- =============================================================================
begin;

-- ---------- fixtures (as owner) ----------
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-00000000000a', 'super@test.local',    '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-00000000000b', 'employee@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-00000000000c', 'mwstaff@test.local',  '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-00000000000d', 'mwclient@test.local', '{"kind":"client","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-00000000000e', 'wsclient@test.local', '{"kind":"client","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-00000000000f', 'gone@test.local',     '{"kind":"staff","brand_id":"webstix"}');

update public.profiles set status = 'active'
where id::text like '00000000-0000-4000-a000-00000000000%' and email <> 'gone@test.local';
update public.profiles set status = 'deactivated' where email = 'gone@test.local';

insert into public.markets (id, brand_id, name, timezone) values
  ('00000000-0000-4000-b000-000000000001', 'midwest', 'Test Market One', 'America/Chicago'),
  ('00000000-0000-4000-b000-000000000002', 'midwest', 'Test Market Two', 'America/Chicago');
insert into public.profile_markets (profile_id, market_id) values
  ('00000000-0000-4000-a000-00000000000c', '00000000-0000-4000-b000-000000000001');

select app.grant_super_admin('super@test.local');
insert into public.user_roles (profile_id, role_id)
select '00000000-0000-4000-a000-00000000000b'::uuid, id from public.roles where brand_id = 'webstix' and key = 'employee'
union all
select '00000000-0000-4000-a000-00000000000c'::uuid, id from public.roles where brand_id = 'midwest' and key = 'midwest_staff'
union all
select '00000000-0000-4000-a000-00000000000d'::uuid, id from public.roles where brand_id = 'midwest' and key = 'client_user'
union all
select '00000000-0000-4000-a000-00000000000e'::uuid, id from public.roles where brand_id = 'webstix' and key = 'client_user';

-- Midwest staff: home.view limited to their markets (for the market-scope test).
update public.role_permissions set scope = 'market'
where module_id = 'home' and role_id = (select id from public.roles where brand_id = 'midwest' and key = 'midwest_staff');

-- ---------- 1. anon has no access ----------
set local role anon;
do $$ begin
  begin
    perform 1 from public.profiles;
    raise exception 'FAIL 1: anon could read profiles';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ---------- 2. a Webstix client sees only themselves ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-00000000000e","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.profiles) = 1, 'FAIL 2a: client should see exactly one profile';
  assert (select count(*) from public.markets) = 0, 'FAIL 2b: client should see no markets';
  assert (select count(*) from public.audit_log) = 0, 'FAIL 2c: client should see no audit log';
  assert app.has_perm('home', 'view'), 'FAIL 2d: client should open home';
  assert not app.has_perm('admin', 'view'), 'FAIL 2e: client must not open admin';
end $$;
reset role;

-- ---------- 3. Webstix employee sees both brands' staff/clients ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-00000000000b","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.profiles where email like '%@test.local') = 6, 'FAIL 3a: Webstix staff should see all 6 test profiles';
  assert (select count(*) from public.markets where name like 'Test Market%') = 2, 'FAIL 3b: Webstix staff should see Midwest markets';
  assert not app.has_perm('admin', 'view'), 'FAIL 3c: employee must not open admin';
  assert (app.whoami() -> 'permissions' ->> 'home.view') is not null, 'FAIL 3d: whoami should list home.view';
end $$;

-- 3e. can change own display name, cannot change own kind/brand
update public.profiles set display_name = 'Emp' where id = auth.uid();
do $$ begin
  assert (select display_name from public.profiles where id = auth.uid()) = 'Emp', 'FAIL 3e: own display_name update';
  begin
    update public.profiles set kind = 'client' where id = auth.uid();
    raise exception 'FAIL 3f: employee changed own kind';
  exception when insufficient_privilege then null;
  end;
  -- cannot give themselves a role (row silently rejected by RLS -> error on insert)
  begin
    insert into public.user_roles (profile_id, role_id)
    select auth.uid(), id from public.roles where key = 'super_admin';
    raise exception 'FAIL 3g: employee granted a role';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ---------- 4. Midwest staff see only Midwest ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-00000000000c","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.profiles where email like '%@test.local') = 2, 'FAIL 4a: Midwest staff should see 2 Midwest profiles';
  assert (select count(*) from public.profiles where brand_id = 'webstix') = 0, 'FAIL 4b: Midwest staff must not see Webstix profiles';
  assert app.has_perm('home', 'view', 'midwest', '00000000-0000-4000-b000-000000000001'), 'FAIL 4c: own market allowed';
  assert not app.has_perm('home', 'view', 'midwest', '00000000-0000-4000-b000-000000000002'), 'FAIL 4d: other market refused';
  assert not app.has_perm('home', 'view', 'webstix'), 'FAIL 4e: Webstix rows refused';
  assert not app.has_perm('admin', 'view'), 'FAIL 4f: admin is not on app.midwestfamilyportal.com';
end $$;
reset role;

-- ---------- 5. Super Admin: manage roles, audit trail ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-00000000000a","aal":"aal1"}';
insert into public.user_roles (profile_id, role_id)
select '00000000-0000-4000-a000-00000000000b'::uuid, id from public.roles where brand_id = 'webstix' and key = 'manager';
update public.profiles set kind = 'staff', display_name = 'Midwest Client'
where id = '00000000-0000-4000-a000-00000000000d';
do $$ begin
  assert app.is_super_admin(), 'FAIL 5a: super admin flag';
  assert app.has_perm('admin', 'manage_users', 'midwest'), 'FAIL 5b: super admin manages Midwest users';
  assert (app.whoami() ->> 'is_super_admin')::boolean, 'FAIL 5c: whoami super admin';
  assert exists (select 1 from public.audit_log
                 where table_name = 'user_roles' and actor_id = auth.uid()
                   and row_id = '00000000-0000-4000-a000-00000000000b'), 'FAIL 5d: role grant audited';
  assert exists (select 1 from public.audit_log
                 where table_name = 'profiles' and action = 'update' and actor_id = auth.uid()
                   and row_id = '00000000-0000-4000-a000-00000000000d'), 'FAIL 5e: profile update audited';
end $$;
reset role;

-- ---------- 6. the employee (now manager) cannot read the audit log ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-00000000000b","aal":"aal1"}';
do $$ begin
  assert app.has_perm('admin', 'view_users'), 'FAIL 6a: manager can view users';
  assert (select count(*) from public.audit_log) = 0, 'FAIL 6b: manager must not read audit log';
end $$;
reset role;

-- ---------- 7. deactivated staff have no permissions ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-00000000000f","aal":"aal1"}';
do $$ begin
  assert not app.has_perm('home', 'view'), 'FAIL 7a: deactivated user has no permissions';
  assert not app.is_staff(), 'FAIL 7b: deactivated user is not staff';
  assert (select count(*) from public.profiles) = 1, 'FAIL 7c: deactivated user sees only own row';
end $$;
reset role;

-- ---------- 8. settings: market -> brand -> default ----------
insert into public.module_settings (module_id, key, scope_type, brand_id, market_id, value) values
  ('home', 'test_key', 'default', null, null, '"d"'),
  ('home', 'test_key', 'brand', 'midwest', null, '"b"'),
  ('home', 'test_key', 'market', null, '00000000-0000-4000-b000-000000000001', '"m"');
do $$ begin
  assert app.setting('home', 'test_key') = '"d"', 'FAIL 8a: default';
  assert app.setting('home', 'test_key', 'midwest') = '"b"', 'FAIL 8b: brand overrides default';
  assert app.setting('home', 'test_key', 'midwest', '00000000-0000-4000-b000-000000000001') = '"m"', 'FAIL 8c: market overrides brand';
  assert app.setting('home', 'test_key', 'midwest', '00000000-0000-4000-b000-000000000002') = '"b"', 'FAIL 8d: other market falls back to brand';
  assert app.setting('home', 'nope') is null, 'FAIL 8e: unset is null';
end $$;

-- ---------- 9. staff MFA requirement ----------
update public.module_settings set value = 'true' where module_id = 'admin' and key = 'require_staff_mfa';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-00000000000b","aal":"aal1"}';
do $$ begin assert not app.has_perm('home', 'view'), 'FAIL 9a: staff without MFA blocked'; end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-00000000000b","aal":"aal2"}';
do $$ begin assert app.has_perm('home', 'view'), 'FAIL 9b: staff with MFA allowed'; end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-00000000000e","aal":"aal1"}';
do $$ begin assert app.has_perm('home', 'view'), 'FAIL 9c: clients are not asked for MFA'; end $$;
reset role;

select 'ALL PLATFORM RLS TESTS PASSED' as result;
rollback;
