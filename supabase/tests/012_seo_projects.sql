-- =============================================================================
-- SEO Projects (migration 202612100001_seo_projects_module): market access, cost protection, approval -> order,
-- the lock on approved estimates, cross-brand orders (Webstix works on Midwest orders), prospects, files.
-- One transaction, rolled back. Run: npm run db:test.
-- =============================================================================
begin;

-- w1 Webstix employee, w2 Webstix manager, m1 Midwest staff (market A), m2 Midwest staff (A + B),
-- m3 Midwest manager (A), sa Super Admin
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000012a1', 's-w1@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000012a2', 's-w2@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000012a3', 's-m1@test.local', '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000012a4', 's-m2@test.local', '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000012a5', 's-m3@test.local', '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000012a6', 's-sa@test.local', '{"kind":"staff","brand_id":"webstix"}');
update public.profiles set status = 'active', display_name = 'S ' || split_part(email, '@', 1)
 where email like 's-%@test.local';
update public.module_brands set enabled = true where module_id = 'seo_projects';

insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000012a1', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000012a2', 'webstix', 'manager'),
             ('00000000-0000-4000-a000-0000000012a3', 'midwest', 'midwest_staff'),
             ('00000000-0000-4000-a000-0000000012a4', 'midwest', 'midwest_staff'),
             ('00000000-0000-4000-a000-0000000012a5', 'midwest', 'midwest_manager'),
             ('00000000-0000-4000-a000-0000000012a6', 'webstix', 'super_admin')) p(id, brand, key)
  on r.brand_id = p.brand and r.key = p.key;

create temp table k (name text primary key, id uuid);
grant all on k to authenticated;
insert into k
select 'A', id from (select id from public.markets where brand_id = 'midwest' and is_active order by name limit 1) x
union all
select 'B', id from (select id from public.markets where brand_id = 'midwest' and is_active order by name offset 1 limit 1) x;
insert into public.profile_markets (profile_id, market_id) values
  ('00000000-0000-4000-a000-0000000012a3', (select id from k where name = 'A')),
  ('00000000-0000-4000-a000-0000000012a4', (select id from k where name = 'A')),
  ('00000000-0000-4000-a000-0000000012a4', (select id from k where name = 'B')),
  ('00000000-0000-4000-a000-0000000012a5', (select id from k where name = 'A'));

-- Catalog (as the migration owner): a Midwest monthly + one-time product priced in A and B, a Webstix product.
insert into k select 'mwcamp', id from public.seo_campaigns where brand_id = 'midwest' and name = 'SEO Campaign';
insert into k select 'wxcamp', id from public.seo_campaigns where brand_id = 'webstix' and name = 'SEO Campaign';
insert into public.seo_products (id, campaign_id, name, billing_type, default_term_months) values
  ('00000000-0000-4000-d000-0000000012d1', (select id from k where name = 'mwcamp'), 'S Local SEO', 'monthly', 12),
  ('00000000-0000-4000-d000-0000000012d2', (select id from k where name = 'mwcamp'), 'S Setup', 'one_time', 1),
  ('00000000-0000-4000-d000-0000000012d3', (select id from k where name = 'wxcamp'), 'S Webstix SEO', 'monthly', 6);
insert into public.seo_product_prices (product_id, market_id, retail)
select p, m, r from (values
  ('00000000-0000-4000-d000-0000000012d1'::uuid, (select id from k where name = 'A'), 499),
  ('00000000-0000-4000-d000-0000000012d2'::uuid, (select id from k where name = 'A'), 750),
  ('00000000-0000-4000-d000-0000000012d1'::uuid, (select id from k where name = 'B'), 549),
  ('00000000-0000-4000-d000-0000000012d3'::uuid, null, 300)) v(p, m, r);
insert into public.seo_product_costs (price_id, wholesale)
select pr.id, case when pr.retail = 750 then 450 else 300 end from public.seo_product_prices pr
where pr.product_id::text like '00000000-0000-4000-d000-0000000012d%';
do $$ begin
  assert (select brand_id from public.seo_products where id = '00000000-0000-4000-d000-0000000012d1') = 'midwest',
    'FAIL 0a: product brand comes from its campaign';
  assert (select count(*) from public.seo_product_costs c join public.seo_product_prices p on p.id = c.price_id
          where c.market_id is not distinct from p.market_id and c.brand_id = p.brand_id
            and p.product_id::text like '00000000-0000-4000-d000-0000000012d%') = 4, 'FAIL 0b: cost rows copy brand and market';
end $$;

-- ---------- 1. Midwest staff (m1, market A) ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000012a3","aal":"aal1"}';
insert into k select 'e1', public.seo_save_estimate(jsonb_build_object(
  'brand_id', 'midwest', 'market_id', (select id from k where name = 'A'), 'name', 'S Estimate one',
  'domain', ' https://www.Example-Client.com/about ',
  'campaign_id', (select id from k where name = 'mwcamp'), 'start_month', '2027-01-15',
  'items', jsonb_build_array(
     jsonb_build_object('product_id', '00000000-0000-4000-d000-0000000012d2'),
     jsonb_build_object('product_id', '00000000-0000-4000-d000-0000000012d1', 'term_months', 12, 'start_offset', 1))));
do $$
declare ok boolean;
begin
  assert (select start_month from public.seo_estimates where id = (select id from k where name = 'e1')) = '2027-01-01',
    'FAIL 1a: start month is the first of the month';
  assert (select domain from public.seo_estimates where id = (select id from k where name = 'e1')) = 'example-client.com',
    'FAIL 1a2: the estimate keeps the domain as a bare host';
  assert (select sum(retail_price) from public.seo_estimate_items where estimate_id = (select id from k where name = 'e1')) = 1249,
    'FAIL 1b: retail snapshotted from market A prices';
  assert (select count(*) from public.seo_estimate_item_costs) = 0, 'FAIL 1c: a sales rep cannot read estimate costs';
  assert (select count(*) from public.seo_product_costs) = 0, 'FAIL 1d: a sales rep cannot read product costs';
  assert (select count(*) from public.seo_product_prices where product_id = '00000000-0000-4000-d000-0000000012d1') = 1,
    'FAIL 1e: a sales rep sees only their market''s prices';
  assert (select count(*) from public.seo_products where brand_id = 'webstix') = 0, 'FAIL 1f: Midwest staff never see Webstix rows';

  ok := false;
  begin
    perform public.seo_save_estimate(jsonb_build_object('brand_id', 'midwest', 'market_id', (select id from k where name = 'B'),
      'name', 'S wrong market', 'campaign_id', (select id from k where name = 'mwcamp'),
      'items', jsonb_build_array(jsonb_build_object('product_id', '00000000-0000-4000-d000-0000000012d1'))));
  exception when others then ok := true; end;
  assert ok, 'FAIL 1g: a sales rep cannot make an estimate in another market';

  ok := false;
  begin
    insert into public.seo_estimates (brand_id, market_id, name, campaign_id)
    values ('midwest', (select id from k where name = 'A'), 'S direct', (select id from k where name = 'mwcamp'));
  exception when others then ok := true; end;
  assert ok, 'FAIL 1h: estimates are written only through the RPC';

  ok := false;
  begin
    update public.seo_estimate_items set retail_price = 1 where estimate_id = (select id from k where name = 'e1');
    get diagnostics ok = row_count;
    ok := not ok;
  exception when others then ok := true; end;
  assert ok, 'FAIL 1i: items cannot be changed directly';

  -- prospects: in my market yes, elsewhere no
  assert public.seo_add_prospect('midwest', (select id from k where name = 'A'), 'S Prospect Co', 'https://s.example') is not null,
    'FAIL 1j: quick-add a prospect in my market';
  ok := false;
  begin perform public.seo_add_prospect('midwest', (select id from k where name = 'B'), 'S Other Co');
  exception when others then ok := true; end;
  assert ok, 'FAIL 1k: no prospects in another market';

  -- files
  assert app.seo_file_ok('midwest/estimates/' || (select id from k where name = 'e1') || '/a.png', true), 'FAIL 1l: upload to my estimate';
  assert not app.seo_file_ok('midwest/templates/a.png', true), 'FAIL 1m: a sales rep cannot change template images';
  assert app.seo_file_ok('midwest/artwork/base-1.png', false), 'FAIL 1n: a sales rep can read the artwork';
  assert not app.seo_file_ok('webstix/artwork/base-1.png', false), 'FAIL 1o: no Webstix files for Midwest staff';
end $$;
reset role;

-- ---------- 2. Midwest manager (m3, market A) sees cost; m2 can use market B ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000012a5","aal":"aal1"}';
do $$ begin
  assert (select sum(wholesale_price) from public.seo_estimate_item_costs c
          join public.seo_estimate_items i on i.id = c.item_id where i.estimate_id = (select id from k where name = 'e1')) = 750,
    'FAIL 2a: a manager reads the cost snapshot (450 setup + 300 monthly)';
  assert (select count(*) from public.seo_product_costs) >= 2, 'FAIL 2b: a manager reads product costs in their market';
end $$;
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000012a4","aal":"aal1"}';
insert into k select 'e2', public.seo_save_estimate(jsonb_build_object(
  'brand_id', 'midwest', 'market_id', (select id from k where name = 'B'), 'name', 'S Estimate B',
  'campaign_id', (select id from k where name = 'mwcamp'),
  'items', jsonb_build_array(jsonb_build_object('product_id', '00000000-0000-4000-d000-0000000012d1'))));
do $$ begin
  assert (select retail_price from public.seo_estimate_items where estimate_id = (select id from k where name = 'e2')) = 549,
    'FAIL 2c: market B price';
end $$;
reset role;

-- ---------- 3. Webstix employee (w1): own-brand estimates, sees Midwest work, no costs ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000012a1","aal":"aal1"}';
insert into k select 'e3', public.seo_save_estimate(jsonb_build_object(
  'brand_id', 'webstix', 'name', 'S Webstix estimate', 'campaign_id', (select id from k where name = 'wxcamp'),
  'items', jsonb_build_array(jsonb_build_object('product_id', '00000000-0000-4000-d000-0000000012d3'))));
do $$
declare ok boolean := false;
begin
  assert (select market_id from public.seo_estimates where id = (select id from k where name = 'e3')) is null,
    'FAIL 3a: Webstix estimates have no market';
  assert exists (select 1 from public.seo_estimates where id = (select id from k where name = 'e1')),
    'FAIL 3b: Webstix staff see Midwest estimates';
  assert (select count(*) from public.seo_estimate_item_costs) = 0, 'FAIL 3c: an employee cannot read costs';
  begin
    perform public.seo_save_estimate(jsonb_build_object('brand_id', 'midwest', 'market_id', (select id from k where name = 'A'),
      'name', 'S cross', 'campaign_id', (select id from k where name = 'mwcamp'),
      'items', jsonb_build_array(jsonb_build_object('product_id', '00000000-0000-4000-d000-0000000012d1'))));
  exception when others then ok := true; end;
  assert ok, 'FAIL 3d: Webstix staff do not make Midwest estimates';
end $$;
reset role;

-- ---------- 4. Approval: m1 approves e1 -> one order, estimate locked ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000012a3","aal":"aal1"}';
insert into k select 'o1', public.seo_set_estimate_status((select id from k where name = 'e1'), 'approved');
do $$
declare ok boolean;
begin
  assert (select id from k where name = 'o1') is not null, 'FAIL 4a: approving returns the order';
  assert (select count(*) from public.seo_orders where estimate_id = (select id from k where name = 'e1')) = 1, 'FAIL 4b: one order';
  assert exists (select 1 from public.seo_order_members where order_id = (select id from k where name = 'o1')
                 and profile_id = '00000000-0000-4000-a000-0000000012a3'), 'FAIL 4c: the rep is on the order';
  ok := false;
  begin perform public.seo_set_estimate_status((select id from k where name = 'e1'), 'draft');
  exception when others then ok := true; end;
  assert ok, 'FAIL 4d: an approved estimate cannot change status';
  ok := false;
  begin perform public.seo_delete_estimate((select id from k where name = 'e1'));
  exception when others then ok := true; end;
  assert ok, 'FAIL 4e: an approved estimate cannot be deleted';
  ok := false;
  begin
    perform public.seo_save_estimate(jsonb_build_object('id', (select id from k where name = 'e1'),
      'market_id', (select id from k where name = 'A'), 'name', 'S changed', 'campaign_id', (select id from k where name = 'mwcamp'),
      'items', jsonb_build_array(jsonb_build_object('product_id', '00000000-0000-4000-d000-0000000012d1'))));
  exception when others then ok := true; end;
  assert ok, 'FAIL 4f: an approved estimate cannot be edited';
  insert into k select 'th1', public.seo_post_thread((select id from k where name = 'o1'), 'S Kickoff', '<p>S from Midwest</p>', false);
end $$;
reset role;

-- ---------- 5. Webstix employee works on the Midwest order from their own site ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000012a1","aal":"aal1"}';
do $$ begin
  assert exists (select 1 from public.seo_orders where id = (select id from k where name = 'o1')), 'FAIL 5a: Webstix sees the Midwest order';
  perform public.seo_post_comment((select id from k where name = 'th1'), 'S from Webstix');
  insert into public.seo_order_reports (order_id, name, url) values ((select id from k where name = 'o1'), 'S January', 'https://r.example/1');
  insert into public.seo_order_members (order_id, profile_id) values ((select id from k where name = 'o1'), '00000000-0000-4000-a000-0000000012a1');
  assert (select comment_count from public.seo_threads where id = (select id from k where name = 'th1')) = 1
     and (select count(*) from public.seo_thread_comments where order_id = (select id from k where name = 'o1')) = 1,
    'FAIL 5b: Webstix sees the Midwest message and comments on it';
end $$;
reset role;

-- ---------- 6. The Midwest rep sees the Webstix reply by name, and can pick Webstix people ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000012a3","aal":"aal1"}';
do $$
declare ok boolean := false;
begin
  assert (select author_name || ' / ' || author_company from public.seo_thread_comments where body = 'S from Webstix')
         = 'S s-w1 / ' || (select name from public.brands where id = 'webstix'), 'FAIL 6a: author name and company shown';
  assert (select display_name from public.seo_order_members where profile_id = '00000000-0000-4000-a000-0000000012a1') = 'S s-w1',
    'FAIL 6b: member name shown';
  assert exists (select 1 from public.seo_order_people_options((select id from k where name = 'o1')) x
                 where x.id = '00000000-0000-4000-a000-0000000012a1'), 'FAIL 6c: Webstix staff can be put on the order';
  assert (select count(*) from public.seo_order_reports) = 1, 'FAIL 6d: report link visible';
  -- someone else's message cannot be deleted
  begin perform public.seo_delete_comment((select id from public.seo_thread_comments where body = 'S from Webstix'));
  exception when others then ok := true; end;
  assert ok and (select count(*) from public.seo_thread_comments where body = 'S from Webstix') = 1,
    'FAIL 6e: a rep cannot delete someone else''s comment';
  -- market B work is invisible to m1
  assert not exists (select 1 from public.seo_estimates where id = (select id from k where name = 'e2')), 'FAIL 6f: other market hidden';
end $$;
reset role;

-- ---------- 7. Super Admin: catalog, templates, everything ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000012a6","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.seo_estimates where id in (select id from k where name in ('e1', 'e2', 'e3'))) = 3, 'FAIL 7a: sees all';
  update public.seo_products set description = 'S changed' where id = '00000000-0000-4000-d000-0000000012d1';
  assert (select description from public.seo_products where id = '00000000-0000-4000-d000-0000000012d1') = 'S changed', 'FAIL 7b: edits catalog';
  assert app.seo_file_ok('midwest/templates/a.png', true), 'FAIL 7c: manages template images';
end $$;
reset role;

-- ---------- 8. Contact and lost reason (m2, market B, on e2) ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000012a4","aal":"aal1"}';
do $$
declare
  e uuid := (select id from k where name = 'e2');
  ok boolean;
begin
  perform public.seo_save_estimate(jsonb_build_object('id', e, 'market_id', (select id from k where name = 'B'),
    'name', 'S Estimate B', 'campaign_id', (select id from k where name = 'mwcamp'),
    'contact_name', ' Dana Owner ', 'contact_email', ' Dana@Example.COM ',
    'items', jsonb_build_array(jsonb_build_object('product_id', '00000000-0000-4000-d000-0000000012d1'))));
  assert (select contact_name from public.seo_estimates where id = e) = 'Dana Owner', 'FAIL 8a: contact name kept, trimmed';
  assert (select contact_email from public.seo_estimates where id = e) = 'dana@example.com', 'FAIL 8b: contact email kept, lower case';

  ok := false;
  begin
    perform public.seo_save_estimate(jsonb_build_object('id', e, 'market_id', (select id from k where name = 'B'),
      'name', 'S Estimate B', 'campaign_id', (select id from k where name = 'mwcamp'), 'contact_email', 'not an email',
      'items', jsonb_build_array(jsonb_build_object('product_id', '00000000-0000-4000-d000-0000000012d1'))));
  exception when others then ok := true; end;
  assert ok, 'FAIL 8c: a bad contact email is refused';

  perform public.seo_set_estimate_status(e, 'lost', ' Price too high ');
  assert (select lost_reason from public.seo_estimates where id = e) = 'Price too high', 'FAIL 8d: lost reason kept';
  perform public.seo_set_estimate_status(e, 'draft');
  assert (select lost_reason from public.seo_estimates where id = e) is null, 'FAIL 8e: reopening clears the reason';
  perform public.seo_set_estimate_status(e, 'sent');
  assert (select status from public.seo_estimates where id = e) = 'sent', 'FAIL 8f: two-argument calls still work';

  ok := false;
  begin update public.seo_estimates set lost_reason = 'x' where id = e; get diagnostics ok = row_count; ok := not ok;
  exception when others then ok := true; end;
  assert ok, 'FAIL 8g: the reason is written only through the RPC';
end $$;
reset role;

select '012_seo_projects PASSED';
rollback;
