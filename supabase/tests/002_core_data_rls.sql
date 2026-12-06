-- =============================================================================
-- P1 core data RLS tests: clients (organizations, contacts), domains, services.
-- One transaction, rolled back. Run: npm run db:test. Pattern: see 001_platform_rls.sql
-- =============================================================================
begin;

-- ---------- fixtures (as owner) ----------
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000000a1', 'p1-employee@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000a2', 'p1-mwstaff@test.local',  '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000000a3', 'p1-mwclient@test.local', '{"kind":"client","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000000a4', 'p1-wsclient@test.local', '{"kind":"client","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000000a5', 'p1-manager@test.local',  '{"kind":"staff","brand_id":"webstix"}');
update public.profiles set status = 'active' where email like 'p1-%@test.local';

update public.module_brands set enabled = true where module_id in ('clients', 'domains', 'services');

insert into public.user_roles (profile_id, role_id)
select '00000000-0000-4000-a000-0000000000a1'::uuid, id from public.roles where brand_id = 'webstix' and key = 'employee'
union all
select '00000000-0000-4000-a000-0000000000a5'::uuid, id from public.roles where brand_id = 'webstix' and key = 'manager'
union all
select '00000000-0000-4000-a000-0000000000a2'::uuid, id from public.roles where brand_id = 'midwest' and key = 'midwest_staff'
union all
select '00000000-0000-4000-a000-0000000000a3'::uuid, id from public.roles where brand_id = 'midwest' and key = 'client_user'
union all
select '00000000-0000-4000-a000-0000000000a4'::uuid, id from public.roles where brand_id = 'webstix' and key = 'client_user';

-- Midwest staff work in La Crosse only.
insert into public.profile_markets (profile_id, market_id)
select '00000000-0000-4000-a000-0000000000a2', id from public.markets where code = 'mwf_la_crosse';

-- Customers get read access to their own organization (the portal grants this in P5).
insert into public.role_permissions (role_id, module_id, action, scope)
select r.id, m.module_id, 'view', 'own' from public.roles r
cross join (values ('clients'), ('domains'), ('services')) m(module_id)
where r.key = 'client_user'
on conflict do nothing;

-- Three clients: WebStix, Midwest La Crosse, Midwest Eau Claire.
insert into public.organizations (id, brand_id, market_id, name) values
  ('00000000-0000-4000-c000-000000000001', 'webstix', null, 'P1 Test WebStix Co'),
  ('00000000-0000-4000-c000-000000000002', 'midwest', (select id from public.markets where code = 'mwf_la_crosse'), 'P1 Test La Crosse Co'),
  ('00000000-0000-4000-c000-000000000003', 'midwest', (select id from public.markets where code = 'mwf_eau_claire'), 'P1 Test Eau Claire Co');
update public.profiles set organization_id = '00000000-0000-4000-c000-000000000002' where email = 'p1-mwclient@test.local';
update public.profiles set organization_id = '00000000-0000-4000-c000-000000000001' where email = 'p1-wsclient@test.local';

insert into public.contacts (organization_id, first_name, email, is_primary)
select id, 'Contact', 'c' || right(id::text, 1) || '@client.test', true from public.organizations where name like 'P1 Test%';
insert into public.domains (id, organization_id, name, expires_on) values
  ('00000000-0000-4000-d000-000000000001', '00000000-0000-4000-c000-000000000001', 'p1-webstix.test', current_date + 20),
  ('00000000-0000-4000-d000-000000000002', '00000000-0000-4000-c000-000000000002', 'p1-lacrosse.test', current_date + 200),
  ('00000000-0000-4000-d000-000000000003', '00000000-0000-4000-c000-000000000003', 'p1-eauclaire.test', null);
insert into public.services (id, name, default_billing_cycle) values
  ('00000000-0000-4000-e000-000000000001', 'P1 Test Hosting', 'annual');
insert into public.client_services (organization_id, service_id, billing_cycle, price, start_date)
select id, '00000000-0000-4000-e000-000000000001', 'annual', 120, current_date - 400
from public.organizations where name like 'P1 Test%';

-- ---------- 1. brand and market are copied from the organization ----------
do $$ begin
  assert (select count(*) from public.contacts c join public.organizations o on o.id = c.organization_id
          where o.name like 'P1 Test%' and (c.brand_id, c.market_id) is not distinct from (o.brand_id, o.market_id)) = 3,
         'FAIL 1a: contacts carry the org brand/market';
  assert (select brand_id from public.domains where name = 'p1-lacrosse.test') = 'midwest', 'FAIL 1b: domain brand';
  assert (select count(*) from public.client_services cs join public.organizations o on o.id = cs.organization_id
          where o.name like 'P1 Test%' and cs.brand_id = o.brand_id) = 3, 'FAIL 1c: client service brand';
  assert (select next_renewal_on from public.client_services
          where organization_id = '00000000-0000-4000-c000-000000000001') = (current_date - 400 + interval '2 years')::date,
         'FAIL 1d: next renewal computed from the start date';
  begin
    insert into public.organizations (brand_id, name) values ('midwest', 'P1 Test No Market');
    raise exception 'FAIL 1e: Midwest client without market accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.organizations (brand_id, market_id, name)
    values ('webstix', (select id from public.markets where code = 'mwf_la_crosse'), 'P1 Test Wrong Market');
    raise exception 'FAIL 1f: WebStix client with a Midwest market accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.organizations (brand_id, name) values ('webstix', 'p1 test webstix co ');
    raise exception 'FAIL 1g: duplicate client name accepted';
  exception when unique_violation then null;
  end;
  begin
    insert into public.contacts (organization_id, first_name, is_primary)
    values ('00000000-0000-4000-c000-000000000001', 'Second', true);
    raise exception 'FAIL 1h: second primary contact accepted';
  exception when unique_violation then null;
  end;
end $$;

-- ---------- 2. anon sees nothing ----------
set local role anon;
do $$ begin
  begin
    perform 1 from public.organizations;
    raise exception 'FAIL 2: anon could read organizations';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ---------- 3. WebStix employee: both brands, can edit, cannot delete ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000a1","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.organizations where name like 'P1 Test%') = 3, 'FAIL 3a: employee sees all 3 clients';
  assert (select count(*) from public.domains where name like 'p1-%') = 3, 'FAIL 3b: employee sees all 3 domains';
  assert (select count(*) from public.services where name = 'P1 Test Hosting') = 1, 'FAIL 3c: catalog readable';
  assert (select count(*) from public.organization_options where name like 'P1 Test%') = 3, 'FAIL 3d: picker view';
end $$;
update public.organizations set phone = '555' where id = '00000000-0000-4000-c000-000000000002';
do $$ begin
  assert (select phone from public.organizations where id = '00000000-0000-4000-c000-000000000002') = '555', 'FAIL 3e: employee edits';
  begin
    update public.organizations set deleted_at = now() where id = '00000000-0000-4000-c000-000000000001';
    raise exception 'FAIL 3f: employee soft-deleted a client';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.services (name) values ('P1 Test Not Allowed');
    raise exception 'FAIL 3g: employee changed the catalog';
  exception when insufficient_privilege then null;
  end;
end $$;
delete from public.organizations where id = '00000000-0000-4000-c000-000000000003';
do $$ begin
  assert exists (select 1 from public.organizations where id = '00000000-0000-4000-c000-000000000003'), 'FAIL 3h: only Super Admin hard-deletes';
end $$;
reset role;

-- ---------- 4. WebStix manager: soft delete and catalog ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000a5","aal":"aal1"}';
insert into public.services (name, default_billing_cycle) values ('P1 Test Care Plan', 'monthly');
update public.domains set deleted_at = now() where id = '00000000-0000-4000-d000-000000000003';
do $$ begin
  assert exists (select 1 from public.services where name = 'P1 Test Care Plan'), 'FAIL 4a: manager edits catalog';
  assert (select deleted_at is not null from public.domains where id = '00000000-0000-4000-d000-000000000003'),
         'FAIL 4b: whoever may delete still sees the deleted domain (to restore it)';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000a1","aal":"aal1"}';
do $$ begin
  assert not exists (select 1 from public.domains where id = '00000000-0000-4000-d000-000000000003'),
         'FAIL 4c: soft-deleted domain hidden from staff without delete';
end $$;
reset role;

-- ---------- 5. Midwest staff (La Crosse): own market only ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000a2","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.organizations where name like 'P1 Test%') = 1, 'FAIL 5a: sees only the La Crosse client';
  assert (select name from public.organizations where name like 'P1 Test%') = 'P1 Test La Crosse Co', 'FAIL 5b';
  assert (select count(*) from public.contacts c join public.organizations o on o.id = c.organization_id
          where o.name like 'P1 Test%') = 1, 'FAIL 5c: contacts of own market only';
  assert (select count(*) from public.domains where name like 'p1-%') = 1, 'FAIL 5d: domains of own market only';
  assert (select count(*) from public.client_services where organization_id::text like '00000000-0000-4000-c000-%') = 1,
         'FAIL 5e: services of own market only';
  assert (select count(*) from public.services where name = 'P1 Test Hosting') = 1, 'FAIL 5f: WebStix catalog readable';
  begin
    insert into public.organizations (brand_id, market_id, name)
    values ('midwest', (select id from public.markets where code = 'mwf_eau_claire'), 'P1 Test Other Market');
    raise exception 'FAIL 5g: created a client in another market';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.organizations (brand_id, name) values ('webstix', 'P1 Test WebStix By Midwest');
    raise exception 'FAIL 5h: created a WebStix client';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.domains (organization_id, name) values ('00000000-0000-4000-c000-000000000002', 'p1-new.test');
    raise exception 'FAIL 5i: midwest_staff has no domains.create by default';
  exception when insufficient_privilege then null;
  end;
end $$;
-- may give the La Crosse client a WebStix service
insert into public.client_services (organization_id, service_id, billing_cycle)
values ('00000000-0000-4000-c000-000000000002', '00000000-0000-4000-e000-000000000001', 'monthly');
-- moving their client to another market is refused (row would leave their markets)
do $$ begin
  begin
    update public.organizations set market_id = (select id from public.markets where code = 'mwf_eau_claire')
    where id = '00000000-0000-4000-c000-000000000002';
    raise exception 'FAIL 5j: moved a client out of own market';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ---------- 6. Customers: own organization only, read-only ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000a3","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.organizations) = 1, 'FAIL 6a: Midwest client sees only own org';
  assert (select count(*) from public.domains) = 1, 'FAIL 6b: own domains only';
  assert (select count(*) from public.client_services) = 2, 'FAIL 6c: own services only';
end $$;
update public.organizations set name = 'Hacked' where id = '00000000-0000-4000-c000-000000000002';
do $$ begin
  assert (select name from public.organizations where id = '00000000-0000-4000-c000-000000000002') = 'P1 Test La Crosse Co',
         'FAIL 6d: client edited own organization';
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000a4","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.organizations) = 1
     and (select name from public.organizations) = 'P1 Test WebStix Co', 'FAIL 6e: WebStix client sees only own org';
  assert (select count(*) from public.contacts) = 1, 'FAIL 6f: own contacts only';
end $$;
reset role;

-- ---------- 7. Organization moves market: children follow ----------
update public.organizations set market_id = (select id from public.markets where code = 'mwf_eau_claire')
where id = '00000000-0000-4000-c000-000000000002';
do $$ begin
  assert (select count(*) from public.contacts c where c.organization_id = '00000000-0000-4000-c000-000000000002'
          and c.market_id = (select id from public.markets where code = 'mwf_eau_claire')) = 1, 'FAIL 7a: contacts follow';
  assert (select market_id from public.domains where name = 'p1-lacrosse.test')
       = (select id from public.markets where code = 'mwf_eau_claire'), 'FAIL 7b: domains follow';
  assert (select count(*) from public.client_services where organization_id = '00000000-0000-4000-c000-000000000002'
          and market_id = (select id from public.markets where code = 'mwf_eau_claire')) = 2, 'FAIL 7c: services follow';
end $$;

-- ---------- 8. modules switched off: no access ----------
update public.module_brands set enabled = false where module_id = 'clients' and brand_id = 'webstix';
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000000a1","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.organizations) = 0, 'FAIL 8: clients module off for WebStix';
end $$;
reset role;

select 'ALL CORE DATA RLS TESTS PASSED' as result;
rollback;
