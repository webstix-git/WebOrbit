-- Module: seo_projects ("SEO Projects": estimate -> proposal -> approved order). Manifest: src/modules/seo_projects/module.ts
-- Scope: docs/product/seo-projects-scope.md. Rebuilt from the MWF Estimator (Lovable), for both brands.
-- Who sees what:
--   * Estimates and orders: seo_projects.view on the row's brand; market-scoped roles only their markets.
--     WebStix staff can see both brands (app.can_see_brand), so they work on Midwest orders from crm.webstix.com.
--   * Orders are also visible to their members (People on the order).
--   * Cost (wholesale) lives in separate tables, readable only with seo_projects.view_cost.
--   * Estimates and items are written only through the RPCs below, which snapshot prices server-side.
select app.register_module('seo_projects', 'SEO Projects', 'operational',
  array['view', 'create', 'edit', 'delete', 'approve', 'view_cost', 'manage_catalog', 'manage_templates'], 25,
  'Estimates, proposals and SEO orders');
update public.module_brands set enabled = true where module_id = 'seo_projects';

-- -----------------------------------------------------------------------------
-- Catalog: campaigns, products, features, prices (retail) and costs (wholesale)
-- -----------------------------------------------------------------------------
create table public.seo_campaigns (
  id          uuid primary key default gen_random_uuid(),
  brand_id    text not null references public.brands (id),
  name        text not null check (length(trim(name)) > 0),
  description text,
  is_active   boolean not null default true,
  sort_order  int not null default 100,
  legacy_id   text,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (brand_id, name)
);

create table public.seo_products (
  id                  uuid primary key default gen_random_uuid(),
  brand_id            text not null references public.brands (id),
  campaign_id         uuid not null references public.seo_campaigns (id),
  name                text not null check (length(trim(name)) > 0),
  description         text not null default '',
  details             text not null default '',
  billing_type        text not null default 'monthly' check (billing_type in ('monthly', 'one_time')),
  default_term_months int not null default 12 check (default_term_months between 1 and 60),
  subcategory         text,
  is_active           boolean not null default true,
  sort_order          int not null default 100,
  deleted_at          timestamptz,
  legacy_id           text,
  created_at          timestamptz not null default now(),
  created_by          uuid,
  updated_at          timestamptz not null default now(),
  updated_by          uuid
);
create index seo_products_campaign_idx on public.seo_products (campaign_id, sort_order);

create table public.seo_product_features (
  id          uuid primary key default gen_random_uuid(),
  brand_id    text not null references public.brands (id),
  product_id  uuid not null references public.seo_products (id) on delete cascade,
  label       text not null check (length(trim(label)) > 0),
  sort_order  int not null default 100,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
create index seo_product_features_product_idx on public.seo_product_features (product_id, sort_order);

-- One price row per product and market (market null = brand-wide, e.g. WebStix).
create table public.seo_product_prices (
  id          uuid primary key default gen_random_uuid(),
  brand_id    text not null references public.brands (id),
  product_id  uuid not null references public.seo_products (id) on delete cascade,
  market_id   uuid,
  is_enabled  boolean not null default true,
  retail      numeric(12, 2) not null default 0 check (retail >= 0),
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  foreign key (market_id, brand_id) references public.markets (id, brand_id),
  unique nulls not distinct (product_id, market_id)
);
create index seo_product_prices_market_idx on public.seo_product_prices (market_id);

-- Wholesale cost per price row. Only seo_projects.view_cost may read it (the old app leaked this to sales reps).
create table public.seo_product_costs (
  price_id    uuid primary key references public.seo_product_prices (id) on delete cascade,
  brand_id    text not null references public.brands (id),
  market_id   uuid,
  wholesale   numeric(12, 2) not null default 0 check (wholesale >= 0),
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);

-- Children copy brand (and market) from their parent, so policies stay simple.
create or replace function app.seo_child_brand() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  case tg_table_name
    when 'seo_products' then
      new.brand_id := (select c.brand_id from public.seo_campaigns c where c.id = new.campaign_id);
    when 'seo_product_features' then
      new.brand_id := (select p.brand_id from public.seo_products p where p.id = new.product_id);
    when 'seo_product_prices' then
      new.brand_id := (select p.brand_id from public.seo_products p where p.id = new.product_id);
    when 'seo_product_costs' then
      select pr.brand_id, pr.market_id into new.brand_id, new.market_id
      from public.seo_product_prices pr where pr.id = new.price_id;
  end case;
  return new;
end $$;
create trigger seo_products_brand before insert or update of campaign_id on public.seo_products
  for each row execute function app.seo_child_brand();
create trigger seo_product_features_brand before insert or update of product_id on public.seo_product_features
  for each row execute function app.seo_child_brand();
create trigger seo_product_prices_brand before insert or update of product_id on public.seo_product_prices
  for each row execute function app.seo_child_brand();
create trigger seo_product_costs_brand before insert or update of price_id on public.seo_product_costs
  for each row execute function app.seo_child_brand();

-- A new market starts with every live product priced like the brand's highest-priced market (old app's rule).
create or replace function app.seo_seed_market_prices() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  with src as (
    select distinct on (pr.product_id) pr.product_id, pr.retail, coalesce(c.wholesale, 0) wholesale
    from public.seo_product_prices pr
    join public.seo_products p on p.id = pr.product_id and p.deleted_at is null and p.brand_id = new.brand_id
    left join public.seo_product_costs c on c.price_id = pr.id
    where pr.market_id is not null
    order by pr.product_id, pr.retail desc
  ), ins as (
    insert into public.seo_product_prices (product_id, market_id, retail)
    select product_id, new.id, retail from src
    on conflict do nothing
    returning id, product_id
  )
  insert into public.seo_product_costs (price_id, wholesale)
  select ins.id, src.wholesale from ins join src on src.product_id = ins.product_id;
  return new;
end $$;
create trigger markets_seed_seo_prices after insert on public.markets
  for each row execute function app.seo_seed_market_prices();

-- -----------------------------------------------------------------------------
-- Estimates
-- -----------------------------------------------------------------------------
create sequence public.seo_estimate_seq start 1001;
create sequence public.seo_order_seq start 5001;

create table public.seo_estimates (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique default ('EST-' || nextval('public.seo_estimate_seq')),
  brand_id        text not null references public.brands (id),
  market_id       uuid,
  organization_id uuid references public.organizations (id),
  name            text not null check (length(trim(name)) > 0),
  campaign_id     uuid not null references public.seo_campaigns (id),
  status          text not null default 'draft' check (status in ('draft', 'sent', 'approved', 'lost')),
  start_month     date not null default date_trunc('month', now())::date check (extract(day from start_month) = 1),
  notes           text,
  approved_at     timestamptz,
  approved_by     uuid references public.profiles (id),
  legacy_id       text,
  created_at      timestamptz not null default now(),
  created_by      uuid references public.profiles (id),
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  foreign key (market_id, brand_id) references public.markets (id, brand_id)
);
create index seo_estimates_brand_idx on public.seo_estimates (brand_id, market_id, created_at desc);
create index seo_estimates_org_idx on public.seo_estimates (organization_id);

create table public.seo_estimate_items (
  id            uuid primary key default gen_random_uuid(),
  estimate_id   uuid not null references public.seo_estimates (id) on delete cascade,
  brand_id      text not null references public.brands (id),
  product_id    uuid references public.seo_products (id) on delete set null,
  product_name  text not null,
  billing_type  text not null check (billing_type in ('monthly', 'one_time')),
  quantity      int not null default 1 check (quantity >= 1),
  term_months   int not null default 12 check (term_months between 1 and 60),
  start_offset  int not null default 0 check (start_offset between 0 and 59),
  retail_price  numeric(12, 2) not null default 0,
  sort_order    int not null default 0,
  created_at    timestamptz not null default now(),
  created_by    uuid,
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);
create index seo_estimate_items_estimate_idx on public.seo_estimate_items (estimate_id, sort_order);

create table public.seo_estimate_item_costs (
  item_id         uuid primary key references public.seo_estimate_items (id) on delete cascade,
  brand_id        text not null references public.brands (id),
  market_id       uuid,
  wholesale_price numeric(12, 2) not null default 0,
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid
);

-- -----------------------------------------------------------------------------
-- Proposals
-- -----------------------------------------------------------------------------
create table public.seo_proposal_templates (
  id          uuid primary key default gen_random_uuid(),
  brand_id    text not null references public.brands (id),
  slide_type  text not null check (slide_type in ('introduction', 'overview', 'product_intro', 'product_detail',
                'reporting', 'why_us', 'investment', 'monthly_breakdown', 'thank_you')),
  label       text not null,
  title       text not null default '',
  body        text not null default '',
  image_path  text,
  sort_order  int not null default 100,
  is_enabled  boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (brand_id, slide_type)
);

create table public.seo_estimate_slides (
  id          uuid primary key default gen_random_uuid(),
  estimate_id uuid not null references public.seo_estimates (id) on delete cascade,
  brand_id    text not null references public.brands (id),
  slide_type  text not null check (slide_type in ('introduction', 'overview', 'product_intro', 'product_detail',
                'reporting', 'why_us', 'investment', 'monthly_breakdown', 'thank_you', 'custom')),
  product_id  uuid references public.seo_products (id) on delete set null,
  title       text not null default '',
  body        text not null default '',
  image_path  text,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
create index seo_estimate_slides_estimate_idx on public.seo_estimate_slides (estimate_id, sort_order);

-- -----------------------------------------------------------------------------
-- Orders (an approved estimate = the SEO project)
-- -----------------------------------------------------------------------------
create table public.seo_orders (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique default ('ORD-' || nextval('public.seo_order_seq')),
  estimate_id     uuid not null unique references public.seo_estimates (id),
  brand_id        text not null references public.brands (id),
  market_id       uuid,
  organization_id uuid references public.organizations (id),
  status          text not null default 'active' check (status in ('active', 'completed')),
  legacy_id       text,
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  foreign key (market_id, brand_id) references public.markets (id, brand_id)
);
create index seo_orders_brand_idx on public.seo_orders (brand_id, market_id, created_at desc);

create table public.seo_order_members (
  id           uuid primary key default gen_random_uuid(),
  order_id     uuid not null references public.seo_orders (id) on delete cascade,
  brand_id     text not null references public.brands (id),
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  -- a copy of the person's display name: Midwest staff cannot read WebStix profiles, but see who is on the order
  display_name text not null default '',
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  unique (order_id, profile_id)
);
create index seo_order_members_profile_idx on public.seo_order_members (profile_id);

create table public.seo_order_messages (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.seo_orders (id) on delete cascade,
  brand_id    text not null references public.brands (id),
  author_id   uuid not null default auth.uid() references public.profiles (id),
  author_name text not null default '',
  body        text not null check (length(trim(body)) > 0),
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
create index seo_order_messages_order_idx on public.seo_order_messages (order_id, created_at);

create table public.seo_order_reports (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.seo_orders (id) on delete cascade,
  brand_id    text not null references public.brands (id),
  name        text not null check (length(trim(name)) > 0),
  report_date date not null default current_date,
  url         text not null check (url ~* '^https?://'),
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
create index seo_order_reports_order_idx on public.seo_order_reports (order_id, report_date desc);

-- Brand copies for estimate/order children; names for members and messages.
create or replace function app.seo_fill_child() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  case tg_table_name
    when 'seo_estimate_items', 'seo_estimate_slides' then
      new.brand_id := (select e.brand_id from public.seo_estimates e where e.id = new.estimate_id);
    when 'seo_estimate_item_costs' then
      select e.brand_id, e.market_id into new.brand_id, new.market_id
      from public.seo_estimate_items i join public.seo_estimates e on e.id = i.estimate_id where i.id = new.item_id;
    when 'seo_order_members' then
      new.brand_id := (select o.brand_id from public.seo_orders o where o.id = new.order_id);
      new.display_name := (select coalesce(nullif(p.display_name, ''), p.full_name) from public.profiles p where p.id = new.profile_id);
    when 'seo_order_messages' then
      new.brand_id := (select o.brand_id from public.seo_orders o where o.id = new.order_id);
      if tg_op = 'INSERT' then
        new.author_id := auth.uid();
        new.author_name := (select coalesce(nullif(p.display_name, ''), p.full_name) from public.profiles p where p.id = auth.uid());
      end if;
    when 'seo_order_reports' then
      new.brand_id := (select o.brand_id from public.seo_orders o where o.id = new.order_id);
  end case;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['seo_estimate_items', 'seo_estimate_slides', 'seo_estimate_item_costs',
                           'seo_order_members', 'seo_order_messages', 'seo_order_reports'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function app.seo_fill_child()', t || '_fill', t);
  end loop;
end $$;

-- Standard triggers, RLS on, grants.
do $$
declare t text;
begin
  foreach t in array array['seo_campaigns', 'seo_products', 'seo_product_features', 'seo_product_prices',
                           'seo_product_costs', 'seo_estimates', 'seo_estimate_items', 'seo_estimate_item_costs',
                           'seo_proposal_templates', 'seo_estimate_slides', 'seo_orders', 'seo_order_members',
                           'seo_order_messages', 'seo_order_reports'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function app.touch()', t || '_touch', t);
    perform app.enable_audit(format('public.%I', t)::regclass);
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
grant insert, update, delete on public.seo_campaigns, public.seo_products, public.seo_product_features,
  public.seo_product_prices, public.seo_product_costs, public.seo_proposal_templates, public.seo_estimate_slides,
  public.seo_order_members, public.seo_order_messages, public.seo_order_reports to authenticated;
grant update (status) on public.seo_orders to authenticated;

-- -----------------------------------------------------------------------------
-- Helpers for policies (security definer: no RLS loops)
-- -----------------------------------------------------------------------------
create or replace function app.seo_my_order_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.order_id), '{}') from public.seo_order_members m where m.profile_id = auth.uid()
$$;

-- Estimates behind the orders I am on (People see the order's investment even outside their markets).
create or replace function app.seo_my_order_estimate_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(o.estimate_id), '{}') from public.seo_orders o
  join public.seo_order_members m on m.order_id = o.id where m.profile_id = auth.uid()
$$;

-- May I change this estimate (edit permission on its brand/market)? Approved estimates are locked.
create or replace function app.seo_can_edit_estimate(p_estimate uuid, p_allow_approved boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.seo_estimates e
                 where e.id = p_estimate and (p_allow_approved or e.status <> 'approved')
                   and app.has_perm('seo_projects', 'edit', e.brand_id, e.market_id))
$$;

-- May I work on this order (edit permission, or I am on its People list)?
create or replace function app.seo_can_work_order(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.seo_orders o
                 where o.id = p_order
                   and (app.has_perm('seo_projects', 'edit', o.brand_id, o.market_id)
                        or exists (select 1 from public.seo_order_members m where m.order_id = o.id and m.profile_id = auth.uid())))
$$;

revoke execute on function app.seo_my_order_ids(), app.seo_my_order_estimate_ids(), app.seo_can_edit_estimate(uuid, boolean),
  app.seo_can_work_order(uuid) from public, anon;
grant execute on function app.seo_my_order_ids(), app.seo_my_order_estimate_ids(), app.seo_can_edit_estimate(uuid, boolean),
  app.seo_can_work_order(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Policies
-- -----------------------------------------------------------------------------
-- Catalog: readable with view on the brand (staff only); written with manage_catalog.
create policy seo_campaigns_read on public.seo_campaigns for select to authenticated
  using ((select app.is_staff()) and brand_id = any ((select app.perm_brands('seo_projects', 'view'))::text[]));
create policy seo_products_read on public.seo_products for select to authenticated
  using ((select app.is_staff()) and brand_id = any ((select app.perm_brands('seo_projects', 'view'))::text[]));
create policy seo_product_features_read on public.seo_product_features for select to authenticated
  using ((select app.is_staff()) and brand_id = any ((select app.perm_brands('seo_projects', 'view'))::text[]));
create policy seo_product_prices_read on public.seo_product_prices for select to authenticated
  using ((select app.is_staff()) and brand_id = any ((select app.perm_brands('seo_projects', 'view'))::text[])
         and (market_id is null or (select app.perm_market_free('seo_projects', 'view'))
              or market_id = any ((select app.my_market_ids())::uuid[])));
create policy seo_product_costs_read on public.seo_product_costs for select to authenticated
  using ((select app.is_staff()) and brand_id = any ((select app.perm_brands('seo_projects', 'view_cost'))::text[])
         and (market_id is null or (select app.perm_market_free('seo_projects', 'view_cost'))
              or market_id = any ((select app.my_market_ids())::uuid[])));
select app.policy_write('seo_campaigns', $p$app.has_perm('seo_projects', 'manage_catalog', brand_id)$p$);
select app.policy_write('seo_products', $p$app.has_perm('seo_projects', 'manage_catalog', brand_id)$p$);
select app.policy_write('seo_product_features', $p$app.has_perm('seo_projects', 'manage_catalog', brand_id)$p$);
select app.policy_write('seo_product_prices', $p$app.has_perm('seo_projects', 'manage_catalog', brand_id)$p$);
select app.policy_write('seo_product_costs', $p$app.has_perm('seo_projects', 'manage_catalog', brand_id) and app.has_perm('seo_projects', 'view_cost', brand_id)$p$);

-- Estimates: view on brand + market rule. Written only through the RPCs (no write policies).
create policy seo_estimates_read on public.seo_estimates for select to authenticated
  using ((select app.is_staff()) and (
           (brand_id = any ((select app.perm_brands('seo_projects', 'view'))::text[])
            and (market_id is null or (select app.perm_market_free('seo_projects', 'view'))
                 or market_id = any ((select app.my_market_ids())::uuid[])))
           or id = any ((select app.seo_my_order_estimate_ids())::uuid[])));
create policy seo_estimate_items_read on public.seo_estimate_items for select to authenticated
  using (estimate_id in (select e.id from public.seo_estimates e));
create policy seo_estimate_item_costs_read on public.seo_estimate_item_costs for select to authenticated
  using ((select app.is_staff()) and brand_id = any ((select app.perm_brands('seo_projects', 'view_cost'))::text[])
         and (market_id is null or (select app.perm_market_free('seo_projects', 'view_cost'))
              or market_id = any ((select app.my_market_ids())::uuid[])));

-- Proposal templates: view to read, manage_templates to write. Slides: like their estimate; edits allowed after approval.
create policy seo_proposal_templates_read on public.seo_proposal_templates for select to authenticated
  using ((select app.is_staff()) and brand_id = any ((select app.perm_brands('seo_projects', 'view'))::text[]));
select app.policy_write('seo_proposal_templates', $p$app.has_perm('seo_projects', 'manage_templates', brand_id)$p$);
create policy seo_estimate_slides_read on public.seo_estimate_slides for select to authenticated
  using (estimate_id in (select e.id from public.seo_estimates e));
select app.policy_write('seo_estimate_slides', $p$app.seo_can_edit_estimate(estimate_id, true)$p$);

-- Orders: view on brand + market rule, or I am on the order. Status: edit permission. Created only by approval.
create policy seo_orders_read on public.seo_orders for select to authenticated
  using ((select app.is_staff()) and (
           (brand_id = any ((select app.perm_brands('seo_projects', 'view'))::text[])
            and (market_id is null or (select app.perm_market_free('seo_projects', 'view'))
                 or market_id = any ((select app.my_market_ids())::uuid[])))
           or id = any ((select app.seo_my_order_ids())::uuid[])));
create policy seo_orders_update on public.seo_orders for update to authenticated
  using (app.has_perm('seo_projects', 'edit', brand_id, market_id))
  with check (app.has_perm('seo_projects', 'edit', brand_id, market_id));

create policy seo_order_members_read on public.seo_order_members for select to authenticated
  using (order_id in (select o.id from public.seo_orders o));
select app.policy_write('seo_order_members', $p$app.seo_can_work_order(order_id)$p$);

create policy seo_order_messages_read on public.seo_order_messages for select to authenticated
  using (order_id in (select o.id from public.seo_orders o));
create policy seo_order_messages_insert on public.seo_order_messages for insert to authenticated
  with check (author_id = (select auth.uid()) and order_id in (select o.id from public.seo_orders o));
create policy seo_order_messages_delete on public.seo_order_messages for delete to authenticated
  using (author_id = (select auth.uid()));

create policy seo_order_reports_read on public.seo_order_reports for select to authenticated
  using (order_id in (select o.id from public.seo_orders o));
select app.policy_write('seo_order_reports', $p$app.seo_can_work_order(order_id)$p$);

-- Order messages update live on both sites.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.seo_order_messages;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- RPCs: save, status, delete, add prospect, people for an order
-- -----------------------------------------------------------------------------
-- Save an estimate (new when p->>'id' is null). Prices are taken from the catalog here, never from the browser.
-- p = {id?, brand_id, market_id?, organization_id?, name?, campaign_id, start_month, notes?,
--      items: [{product_id, term_months?, start_offset?, quantity?}]}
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
  v_start    date := date_trunc('month', coalesce(nullif(p->>'start_month', '')::date, now()::date))::date;
  v_item     jsonb;
  v_prod     public.seo_products;
  v_price    public.seo_product_prices;
  v_item_id  uuid;
  v_sort     int := 0;
  v_term     int;
begin
  if not app.is_staff() then raise exception 'Staff only' using errcode = '42501'; end if;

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
    insert into public.seo_estimates (brand_id, market_id, organization_id, name, campaign_id, start_month, notes, created_by)
    values (v_brand, v_market, v_org, v_name, v_campaign, v_start, nullif(p->>'notes', ''), auth.uid())
    returning id into v_id;
  else
    update public.seo_estimates
       set market_id = v_market, organization_id = v_org, name = v_name, campaign_id = v_campaign,
           start_month = v_start, notes = nullif(p->>'notes', '')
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

-- Change status. Approving needs "approve", creates the order once and locks the estimate.
create or replace function public.seo_set_estimate_status(p_id uuid, p_status text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.seo_estimates;
  v_order uuid;
begin
  select * into v from public.seo_estimates where id = p_id;
  if v.id is null then raise exception 'Estimate not found' using errcode = 'P0002'; end if;
  if p_status not in ('draft', 'sent', 'approved', 'lost') then raise exception 'Unknown status' using errcode = '22023'; end if;
  if v.status = 'approved' then raise exception 'An approved estimate cannot be changed' using errcode = '42501'; end if;
  if not app.has_perm('seo_projects', case when p_status = 'approved' then 'approve' else 'edit' end, v.brand_id, v.market_id) then
    raise exception 'You cannot change this estimate' using errcode = '42501';
  end if;
  update public.seo_estimates
     set status = p_status,
         approved_at = case when p_status = 'approved' then now() end,
         approved_by = case when p_status = 'approved' then auth.uid() end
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

create or replace function public.seo_delete_estimate(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.seo_estimates;
begin
  select * into v from public.seo_estimates where id = p_id;
  if v.id is null then raise exception 'Estimate not found' using errcode = 'P0002'; end if;
  if v.status = 'approved' then raise exception 'An approved estimate cannot be deleted' using errcode = '42501'; end if;
  if not app.has_perm('seo_projects', 'delete', v.brand_id, v.market_id) then
    raise exception 'You cannot delete this estimate' using errcode = '42501';
  end if;
  delete from public.seo_estimates where id = p_id;
end $$;

-- Quick-add a prospect client from the estimate wizard (the clients module's own rights are not needed).
alter table public.organizations drop constraint organizations_status_check;
alter table public.organizations add constraint organizations_status_check check (status in ('active', 'inactive', 'prospect'));

create or replace function public.seo_add_prospect(p_brand text, p_market uuid, p_name text, p_website text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_brand is distinct from app.my_brand() and not app.is_super_admin() then
    raise exception 'Prospects are added for your own company' using errcode = '42501';
  end if;
  if not app.has_perm('seo_projects', 'create', p_brand, p_market) then
    raise exception 'You cannot add prospects in that market' using errcode = '42501';
  end if;
  if nullif(trim(coalesce(p_name, '')), '') is null then raise exception 'Name the prospect' using errcode = '22023'; end if;
  select o.id into v_id from public.organizations o
   where o.brand_id = p_brand and lower(trim(o.name)) = lower(trim(p_name)) and o.deleted_at is null;
  if v_id is not null then return v_id; end if;
  insert into public.organizations (brand_id, market_id, name, status, website)
  values (p_brand, p_market, trim(p_name), 'prospect', nullif(trim(coalesce(p_website, '')), ''))
  returning id into v_id;
  return v_id;
end $$;

-- People who can be put on an order: active staff of the order's brand and of WebStix (the delivery team).
-- Midwest staff cannot read WebStix profiles directly, so this returns names only.
create or replace function public.seo_order_people_options(p_order uuid)
returns table (id uuid, display_name text, brand_id text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.seo_can_work_order(p_order) then return; end if;
  return query
    select p.id, coalesce(nullif(p.display_name, ''), p.full_name), p.brand_id
    from public.profiles p
    where p.kind = 'staff' and p.status = 'active'
      and p.brand_id in ((select o.brand_id from public.seo_orders o where o.id = p_order), 'webstix')
    order by 2;
end $$;

revoke execute on function public.seo_save_estimate(jsonb), public.seo_set_estimate_status(uuid, text),
  public.seo_delete_estimate(uuid), public.seo_add_prospect(text, uuid, text, text),
  public.seo_order_people_options(uuid) from public, anon;
grant execute on function public.seo_save_estimate(jsonb), public.seo_set_estimate_status(uuid, text),
  public.seo_delete_estimate(uuid), public.seo_add_prospect(text, uuid, text, text),
  public.seo_order_people_options(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Files: private bucket "seo-proposals"
--   <brand>/templates/<file>  and  <brand>/artwork/<file> : read with view, write with manage_templates
--   <brand>/estimates/<estimate id>/<file>                : read when the estimate is visible, write when editable
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('seo-proposals', 'seo-proposals', false)
on conflict (id) do nothing;

create or replace function app.seo_file_ok(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_parts text[] := string_to_array(p_name, '/');
  v_est   uuid;
begin
  if array_length(v_parts, 1) < 3 or not app.is_staff() then return false; end if;
  if v_parts[2] in ('templates', 'artwork') then
    return app.has_perm('seo_projects', case when p_write then 'manage_templates' else 'view' end, v_parts[1]);
  end if;
  if v_parts[2] = 'estimates' and array_length(v_parts, 1) >= 4 then
    begin v_est := v_parts[3]::uuid; exception when others then return false; end;
    if p_write then return app.seo_can_edit_estimate(v_est, true); end if;
    return exists (select 1 from public.seo_estimates e where e.id = v_est and e.brand_id = v_parts[1]
                   and app.has_perm('seo_projects', 'view', e.brand_id, e.market_id));
  end if;
  return false;
end $$;
revoke execute on function app.seo_file_ok(text, boolean) from public, anon;
grant execute on function app.seo_file_ok(text, boolean) to authenticated;

create policy seo_proposals_read on storage.objects for select to authenticated
  using (bucket_id = 'seo-proposals' and app.seo_file_ok(name, false));
create policy seo_proposals_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'seo-proposals' and app.seo_file_ok(name, true));
create policy seo_proposals_update on storage.objects for update to authenticated
  using (bucket_id = 'seo-proposals' and app.seo_file_ok(name, true));
create policy seo_proposals_delete on storage.objects for delete to authenticated
  using (bucket_id = 'seo-proposals' and app.seo_file_ok(name, true));

-- -----------------------------------------------------------------------------
-- Role grants (Super Admin has everything). Catalog and templates: Super Admin unless granted in Admin -> Roles.
-- Midwest: staff = Sales Rep (their markets), manager = Management (their markets + cost).
-- WebStix: employees work on every order and make WebStix estimates; managers also approve, delete and see cost.
-- -----------------------------------------------------------------------------
insert into public.role_permissions (role_id, module_id, action, scope)
select r.id, 'seo_projects', a.action, a.scope
from public.roles r
join (values
  ('midwest_staff',   'view', 'market'), ('midwest_staff',   'create', 'market'), ('midwest_staff',   'edit', 'market'),
  ('midwest_staff',   'delete', 'market'), ('midwest_staff', 'approve', 'market'),
  ('midwest_manager', 'view', 'market'), ('midwest_manager', 'create', 'market'), ('midwest_manager', 'edit', 'market'),
  ('midwest_manager', 'delete', 'market'), ('midwest_manager', 'approve', 'market'), ('midwest_manager', 'view_cost', 'market'),
  ('employee',        'view', 'all'),    ('employee',        'create', 'all'),    ('employee',        'edit', 'all'),
  ('manager',         'view', 'all'),    ('manager',         'create', 'all'),    ('manager',         'edit', 'all'),
  ('manager',         'delete', 'all'),  ('manager',         'approve', 'all'),   ('manager',         'view_cost', 'all')
) as a(role_key, action, scope) on a.role_key = r.key
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Starting content: one campaign and the default proposal slides per brand (the catalog is typed in or imported).
-- -----------------------------------------------------------------------------
insert into public.seo_campaigns (brand_id, name, description, sort_order)
select b.id, 'SEO Campaign', 'Local and organic SEO programs.', 0 from public.brands b
on conflict do nothing;

insert into public.seo_proposal_templates (brand_id, slide_type, label, title, body, sort_order)
select b.id, v.slide_type, v.label, replace(v.title, '{brand}', b.name), replace(v.body, '{brand}', b.name), v.sort
from public.brands b, (values
  ('introduction', 'Introduction', 'Growth proposal for {client}', e'Prepared for {client} in {market}.\nPrepared by {rep} · {date}', 0),
  ('overview', 'Overview', 'Overview', 'We help local businesses in {market} get found by the customers already searching for them. This proposal outlines a {campaign} built around your goals.', 1),
  ('product_intro', 'Product intro', '{product}', '{product_description}', 2),
  ('product_detail', 'Product detail', '{product}: what is included', '{product_details}', 3),
  ('reporting', 'Reporting', 'Reporting you can trust', 'Every month you receive a clear report covering rankings, traffic, calls and leads, plus a review call with your account manager.', 4),
  ('why_us', 'Why us', 'Why {brand}', 'Local roots, dedicated teams and transparent month-to-month reporting.', 5),
  ('investment', 'Investment', 'Your investment', 'Products and pricing for {client}.', 6),
  ('monthly_breakdown', 'Monthly breakdown', 'Monthly breakdown', 'Month-by-month investment schedule.', 7),
  ('thank_you', 'Thank you', 'Thank you', 'Questions? Contact {rep}.', 8)
) as v(slide_type, label, title, body, sort)
on conflict do nothing;

-- The "SEO" project type in Projects is retired: an approved SEO order is the SEO project (decision 2026-12-10).
-- Existing rows keep their type; the form no longer offers it. The "SEO" task type will link to an order.
comment on column public.projects.type is 'website_quick | website_regular | internal (seo: legacy only; SEO work lives in seo_orders)';
