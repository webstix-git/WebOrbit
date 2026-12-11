-- SEO Projects: who the proposal goes to, and why an estimate was lost (as in the approved prototype).
-- contact_name / contact_email: the person at the client the proposal is for; shown on the estimate (staff only,
--   like the rest of the estimate; clients never read estimates).
-- lost_reason: picked when an estimate is marked lost (Price too high, Went with another agency, ...); cleared when it
--   is reopened. Free text so the list of reasons can change in the app without a migration.

alter table public.seo_estimates
  add column contact_name text check (contact_name is null or length(contact_name) between 1 and 200),
  add column contact_email text check (contact_email is null or (contact_email = lower(contact_email)
                                       and length(contact_email) <= 254 and contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  add column lost_reason text check (lost_reason is null or length(lost_reason) between 1 and 200);
comment on column public.seo_estimates.contact_name is 'Person at the client the proposal is for';
comment on column public.seo_estimates.contact_email is 'Their email (lower case)';
comment on column public.seo_estimates.lost_reason is 'Why the estimate was lost; set when marked lost, cleared on reopen';

-- Same as 202612110001, plus the contact.
create or replace function public.seo_save_estimate(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id       uuid := nullif(p->>'id', '')::uuid;
  v_old      public.seo_estimates;
  v_brand    text;
  v_market   uuid := nullif(p->>'market_id', '')::uuid;
  v_org      uuid := nullif(p->>'organization_id', '')::uuid;
  v_campaign uuid := nullif(p->>'campaign_id', '')::uuid;
  v_name     text := nullif(trim(coalesce(p->>'name', '')), '');
  v_domain   text := app.seo_clean_domain(p->>'domain');
  v_cname    text := nullif(trim(coalesce(p->>'contact_name', '')), '');
  v_cemail   text := nullif(lower(trim(coalesce(p->>'contact_email', ''))), '');
  v_start    date := date_trunc('month', coalesce(nullif(p->>'start_month', '')::date, now()::date))::date;
  v_item     jsonb;
  v_prod     public.seo_products;
  v_price    public.seo_product_prices;
  v_item_id  uuid;
  v_sort     int := 0;
  v_term     int;
begin
  if not app.is_staff() then raise exception 'Staff only' using errcode = '42501'; end if;
  if v_cemail is not null and (length(v_cemail) > 254 or v_cemail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Check the contact email' using errcode = '22023';
  end if;
  if length(v_cname) > 200 then raise exception 'Keep the contact name short' using errcode = '22023'; end if;

  if v_id is null then
    v_brand := p->>'brand_id';
    if v_brand is distinct from app.my_brand() and not app.is_super_admin() then
      raise exception 'Estimates are made for your own company' using errcode = '42501';
    end if;
  else
    select * into v_old from public.seo_estimates where id = v_id;
    if v_old.id is null then raise exception 'Estimate not found' using errcode = 'P0002'; end if;
    if v_old.status = 'approved' then raise exception 'An approved estimate cannot be changed' using errcode = '42501'; end if;
    v_brand := v_old.brand_id;
    if not app.has_perm('seo_projects', 'edit', v_old.brand_id, v_old.market_id) then
      raise exception 'You cannot edit this estimate' using errcode = '42501';
    end if;
  end if;

  -- Market: required when the brand has markets; must be active and allowed for me.
  if exists (select 1 from public.markets m where m.brand_id = v_brand and m.is_active) then
    if v_market is null then raise exception 'Choose a market' using errcode = '22023'; end if;
    if not exists (select 1 from public.markets m where m.id = v_market and m.brand_id = v_brand and m.is_active) then
      raise exception 'That market is not available' using errcode = '22023';
    end if;
  else
    v_market := null;
  end if;
  if not app.has_perm('seo_projects', case when v_id is null then 'create' else 'edit' end, v_brand, v_market) then
    raise exception 'You cannot make estimates for that market' using errcode = '42501';
  end if;

  if v_org is not null then
    if not exists (select 1 from public.organizations o where o.id = v_org and o.brand_id = v_brand
                   and o.deleted_at is null and (o.market_id is null or v_market is null or o.market_id = v_market)) then
      raise exception 'That client is not in this market' using errcode = '22023';
    end if;
    v_name := coalesce(v_name, (select o.name from public.organizations o where o.id = v_org));
  end if;
  if v_name is null then raise exception 'Give the estimate a name or choose a client' using errcode = '22023'; end if;

  if not exists (select 1 from public.seo_campaigns c where c.id = v_campaign and c.brand_id = v_brand and c.is_active) then
    raise exception 'Choose a campaign' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p->'items', '[]')) = 0 then
    raise exception 'Choose at least one product' using errcode = '22023';
  end if;

  if v_id is null then
    insert into public.seo_estimates (brand_id, market_id, organization_id, name, domain, contact_name, contact_email,
                                      campaign_id, start_month, notes, created_by)
    values (v_brand, v_market, v_org, v_name, v_domain, v_cname, v_cemail, v_campaign, v_start, nullif(p->>'notes', ''),
            auth.uid())
    returning id into v_id;
  else
    update public.seo_estimates
       set market_id = v_market, organization_id = v_org, name = v_name, domain = v_domain, contact_name = v_cname,
           contact_email = v_cemail, campaign_id = v_campaign, start_month = v_start, notes = nullif(p->>'notes', '')
     where id = v_id;
    delete from public.seo_estimate_items where estimate_id = v_id;
  end if;

  for v_item in select * from jsonb_array_elements(p->'items') loop
    select * into v_prod from public.seo_products
     where id = (v_item->>'product_id')::uuid and brand_id = v_brand and campaign_id = v_campaign
       and deleted_at is null and is_active;
    if v_prod.id is null then raise exception 'A product is no longer offered' using errcode = '22023'; end if;
    select * into v_price from public.seo_product_prices
     where product_id = v_prod.id and market_id is not distinct from v_market and is_enabled;
    if v_price.id is null then
      raise exception '% is not offered in this market', v_prod.name using errcode = '22023';
    end if;
    v_term := case when v_prod.billing_type = 'one_time' then 1
                   else least(60, greatest(1, coalesce((v_item->>'term_months')::int, v_prod.default_term_months))) end;
    insert into public.seo_estimate_items (estimate_id, product_id, product_name, billing_type, quantity, term_months,
                                           start_offset, retail_price, sort_order)
    values (v_id, v_prod.id, v_prod.name, v_prod.billing_type, greatest(1, coalesce((v_item->>'quantity')::int, 1)),
            v_term, least(59, greatest(0, coalesce((v_item->>'start_offset')::int, 0))), v_price.retail, v_sort)
    returning id into v_item_id;
    insert into public.seo_estimate_item_costs (item_id, wholesale_price)
    values (v_item_id, coalesce((select c.wholesale from public.seo_product_costs c where c.price_id = v_price.id), 0));
    v_sort := v_sort + 1;
  end loop;
  return v_id;
end $$;

-- Same as 202612100001, plus an optional reason that is kept when the estimate is marked lost and cleared otherwise.
-- The two-argument version is replaced; a call without p_reason still works through the default.
drop function public.seo_set_estimate_status(uuid, text);
create function public.seo_set_estimate_status(p_id uuid, p_status text, p_reason text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.seo_estimates;
  v_order uuid;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  select * into v from public.seo_estimates where id = p_id;
  if v.id is null then raise exception 'Estimate not found' using errcode = 'P0002'; end if;
  if p_status not in ('draft', 'sent', 'approved', 'lost') then raise exception 'Unknown status' using errcode = '22023'; end if;
  if v.status = 'approved' then raise exception 'An approved estimate cannot be changed' using errcode = '42501'; end if;
  if not app.has_perm('seo_projects', case when p_status = 'approved' then 'approve' else 'edit' end, v.brand_id, v.market_id) then
    raise exception 'You cannot change this estimate' using errcode = '42501';
  end if;
  if length(v_reason) > 200 then raise exception 'Keep the reason short' using errcode = '22023'; end if;
  update public.seo_estimates
     set status = p_status,
         approved_at = case when p_status = 'approved' then now() end,
         approved_by = case when p_status = 'approved' then auth.uid() end,
         lost_reason = case when p_status = 'lost' then v_reason end
   where id = p_id;
  if p_status = 'approved' then
    insert into public.seo_orders (estimate_id, brand_id, market_id, organization_id)
    values (v.id, v.brand_id, v.market_id, v.organization_id)
    on conflict (estimate_id) do nothing
    returning id into v_order;
    -- the person who made the estimate is on the order from the start
    if v_order is not null and v.created_by is not null then
      insert into public.seo_order_members (order_id, profile_id) values (v_order, v.created_by) on conflict do nothing;
    end if;
  end if;
  return (select o.id from public.seo_orders o where o.estimate_id = p_id);
end $$;
revoke execute on function public.seo_set_estimate_status(uuid, text, text) from public, anon;
grant execute on function public.seo_set_estimate_status(uuid, text, text) to authenticated;
