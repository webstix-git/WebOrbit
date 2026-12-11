-- =============================================================================
-- Profile pictures (migration 202612110005_platform_avatars): you set your own, not someone else's; files only in
-- your own folder; anyone signed in can look up pictures by id (only id + path come back). Rolled back.
-- =============================================================================
begin;

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000014a1', 'av-w1@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000014a2', 'av-m1@test.local', '{"kind":"staff","brand_id":"midwest"}');
update public.profiles set status = 'active' where email like 'av-%@test.local';
insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000014a1', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000014a2', 'midwest', 'midwest_staff')) p(id, brand, key)
  on r.brand_id = p.brand and r.key = p.key;

-- ---------- 1. Webstix employee: own picture ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000014a1","aal":"aal1"}';
do $$ declare ok boolean := false; begin
  update public.profiles set avatar_path = '00000000-0000-4000-a000-0000000014a1/abcdef12.png'
   where id = '00000000-0000-4000-a000-0000000014a1';
  assert (select avatar_path from public.profiles where id = '00000000-0000-4000-a000-0000000014a1') is not null,
    'FAIL 1a: you can set your own picture';
  begin
    update public.profiles set avatar_path = '00000000-0000-4000-a000-0000000014a2/abcdef12.png'
     where id = '00000000-0000-4000-a000-0000000014a1';
  exception when check_violation then ok := true; end;
  assert ok, 'FAIL 1b: the picture must be in your own folder';
  assert app.avatar_folder_ok('00000000-0000-4000-a000-0000000014a1/x.png'), 'FAIL 1c: own folder writable';
  assert not app.avatar_folder_ok('00000000-0000-4000-a000-0000000014a2/x.png'), 'FAIL 1d: a colleague''s folder is not';
  assert not app.avatar_folder_ok('not-a-uuid/x.png'), 'FAIL 1e: junk paths refused';
end $$;
reset role;

-- ---------- 2. Midwest staff: cannot change a Webstix person's picture, but can see it ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000014a2","aal":"aal1"}';
do $$ begin
  update public.profiles set avatar_path = null where id = '00000000-0000-4000-a000-0000000014a1';
  reset role;
  assert (select avatar_path from public.profiles where id = '00000000-0000-4000-a000-0000000014a1') is not null,
    'FAIL 2a: someone else''s picture cannot be cleared';
  set local role authenticated;
  assert (select avatar_path from public.avatars(array['00000000-0000-4000-a000-0000000014a1',
                                                      '00000000-0000-4000-a000-0000000014a2']::uuid[]))
         = '00000000-0000-4000-a000-0000000014a1/abcdef12.png', 'FAIL 2b: pictures of other people can be looked up';
end $$;
reset role;

-- ---------- 3. Not signed in: nothing ----------
set local role anon;
do $$ declare ok boolean := false; begin
  begin perform public.avatars(array['00000000-0000-4000-a000-0000000014a1']::uuid[]);
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'FAIL 3a: anon cannot look up pictures';
end $$;
reset role;

select '014_avatars PASSED';
rollback;
