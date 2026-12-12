-- =============================================================================
-- sso_logins (migration 202612121200): a ticket id is stored once; only audit readers see the rows; nobody signed in
-- can write them (the Edge Function uses the service role). Rolled back.
-- =============================================================================
begin;

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000015a1', 'sso-m1@test.local', '{"kind":"staff","brand_id":"midwest"}');
update public.profiles set status = 'active' where email = 'sso-m1@test.local';
insert into public.user_roles (profile_id, role_id)
select '00000000-0000-4000-a000-0000000015a1', id from public.roles where brand_id = 'midwest' and key = 'midwest_staff';

insert into public.sso_logins (jti, outcome, profile_id, brand_id)
values ('test-jti-0001', 'signed_in', '00000000-0000-4000-a000-0000000015a1', 'midwest');
do $$ declare ok boolean := false; begin
  begin insert into public.sso_logins (jti, outcome) values ('test-jti-0001', 'not_set_up');
  exception when unique_violation then ok := true; end;
  assert ok, 'FAIL 1a: a ticket id can be stored only once';
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000015a1","aal":"aal1"}';
do $$ declare ok boolean := false; begin
  assert (select count(*) from public.sso_logins where jti like 'test-jti-%') = 0, 'FAIL 2a: staff without audit cannot read';
  begin insert into public.sso_logins (jti, outcome) values ('test-jti-0002', 'signed_in');
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'FAIL 2b: nobody signed in can write a row';
end $$;
reset role;

select '015_sso_logins PASSED';
rollback;
