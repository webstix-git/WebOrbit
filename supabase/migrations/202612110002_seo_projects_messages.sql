-- SEO Projects: Messages, the way the team worked in Basecamp (docs/product/seo-projects-scope.md#messages).
--
-- An order (the SEO project) has messages: a title, a rich-text body (HTML, sanitised in the browser on save and
-- on display) and files; people comment under each message. Three companies take part: WebStix, Midwest Family
-- Support and the client (portal logins added to the order's People).
--
-- Private messages are for WebStix staff only: nobody else can read them, their comments or their files, be
-- subscribed to them or be notified about them (enforced here, not in the UI).
--
-- Messages and comments are written through the RPCs below (they keep counts, subscriptions and the email outbox
-- right); title/body edits go straight to the table (own rows only). Deleting: your own; a Super Admin any.

-- -----------------------------------------------------------------------------
-- Who is who
-- -----------------------------------------------------------------------------
-- WebStix staff (the only people who may see private messages).
create or replace function app.seo_is_webstix_staff(p_profile uuid default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.kind = 'staff' and p.brand_id = 'webstix' from public.profiles p
                   where p.id = coalesce(p_profile, auth.uid()) and p.status = 'active'), false)
$$;

-- The company a person is shown under: their brand for staff, their organization for clients.
create or replace function app.seo_company_of(p_profile uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when p.kind = 'staff' then coalesce(b.name, p.brand_id) else coalesce(o.name, 'Client') end
  from public.profiles p
  left join public.brands b on b.id = p.brand_id
  left join public.organizations o on o.id = p.organization_id
  where p.id = p_profile
$$;

-- -----------------------------------------------------------------------------
-- Orders: a name everyone on it can read (clients cannot read estimates), client logins on People
-- -----------------------------------------------------------------------------
alter table public.seo_orders add column name text not null default '';
comment on column public.seo_orders.name is 'Client name (or the estimate name) when the order was made; shown to clients';
update public.seo_orders o
   set name = coalesce((select g.name from public.organizations g where g.id = o.organization_id),
                       (select e.name from public.seo_estimates e where e.id = o.estimate_id), '');

create or replace function app.seo_order_name() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.name = '' then
    new.name := coalesce((select g.name from public.organizations g where g.id = new.organization_id),
                         (select e.name from public.seo_estimates e where e.id = new.estimate_id), '');
  end if;
  return new;
end $$;
create trigger seo_orders_name before insert on public.seo_orders for each row execute function app.seo_order_name();

alter table public.seo_order_members
  add column kind text not null default 'staff' check (kind in ('staff', 'client')),
  add column company text not null default '';
update public.seo_order_members m set company = coalesce(app.seo_company_of(m.profile_id), '');

-- Members, reports: brand from the order; members also kind, name and company, and only people who belong:
-- active staff of the order's company or WebStix, or a portal login of the order's client.
create or replace function app.seo_fill_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_order public.seo_orders;
  v_p     public.profiles;
begin
  case tg_table_name
    when 'seo_estimate_items', 'seo_estimate_slides' then
      new.brand_id := (select e.brand_id from public.seo_estimates e where e.id = new.estimate_id);
    when 'seo_estimate_item_costs' then
      select e.brand_id, e.market_id into new.brand_id, new.market_id
      from public.seo_estimate_items i join public.seo_estimates e on e.id = i.estimate_id where i.id = new.item_id;
    when 'seo_order_members' then
      select * into v_order from public.seo_orders where id = new.order_id;
      select * into v_p from public.profiles where id = new.profile_id;
      if v_p.id is null or v_p.status <> 'active' then
        raise exception 'That person is not active' using errcode = '22023';
      end if;
      if v_p.kind = 'staff' and v_p.brand_id not in (v_order.brand_id, 'webstix') then
        raise exception 'Only staff of % or WebStix can be on this order', v_order.brand_id using errcode = '22023';
      end if;
      if v_p.kind = 'client' and v_p.organization_id is distinct from v_order.organization_id then
        raise exception 'Only people of this order''s client can be added' using errcode = '22023';
      end if;
      new.brand_id := v_order.brand_id;
      new.kind := v_p.kind;
      new.display_name := coalesce(nullif(v_p.display_name, ''), v_p.full_name);
      new.company := coalesce(app.seo_company_of(v_p.id), '');
    when 'seo_order_reports' then
      new.brand_id := (select o.brand_id from public.seo_orders o where o.id = new.order_id);
    else
      null;
  end case;
  return new;
end $$;

-- Working on an order (People, reports, status) is for staff only; a client on People only reads and talks.
create or replace function app.seo_can_work_order(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_staff() and exists (
    select 1 from public.seo_orders o
     where o.id = p_order
       and (app.has_perm('seo_projects', 'edit', o.brand_id, o.market_id)
            or exists (select 1 from public.seo_order_members m where m.order_id = o.id and m.profile_id = auth.uid())))
$$;

-- Who may see an order: the staff rule of seo_orders_read, or a client login on the order's People.
create or replace function app.seo_can_see_order(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.seo_orders o
     where o.id = p_order
       and case when app.is_staff() then
             (o.brand_id = any (app.perm_brands('seo_projects', 'view'))
              and (o.market_id is null or app.perm_market_free('seo_projects', 'view')
                   or o.market_id = any (app.my_market_ids())))
             or o.id = any (app.seo_my_order_ids())
           else
             o.organization_id = app.my_organization()
             and o.id = any (app.seo_my_order_ids())
             and app.has_perm('seo_projects', 'view', o.brand_id)
           end)
$$;

-- Clients read the orders they are on (header only: estimates stay staff-only).
create policy seo_orders_client_read on public.seo_orders for select to authenticated
  using (not (select app.is_staff())
         and organization_id = (select app.my_organization())
         and id = any ((select app.seo_my_order_ids())::uuid[])
         and app.has_perm('seo_projects', 'view', brand_id));

-- Portal logins may open SEO Projects (they still only see orders they are on).
insert into public.role_permissions (role_id, module_id, action, scope)
select r.id, 'seo_projects', 'view', 'own' from public.roles r where r.key in ('client_admin', 'client_user')
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.seo_threads (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.seo_orders (id) on delete cascade,
  brand_id         text not null references public.brands (id),
  market_id        uuid,
  title            text not null check (length(trim(title)) between 1 and 200),
  body             text not null default '' check (length(body) <= 200000),
  is_private       boolean not null default false,
  author_id        uuid not null references public.profiles (id),
  author_name      text not null default '',
  author_company   text not null default '',
  last_activity_at timestamptz not null default now(),
  comment_count    int not null default 0,
  edited_at        timestamptz,
  deleted_at       timestamptz,
  legacy_id        text,
  created_at       timestamptz not null default now(),
  created_by       uuid,
  updated_at       timestamptz not null default now(),
  updated_by       uuid
);
create index seo_threads_order_idx on public.seo_threads (order_id, last_activity_at desc);
create index seo_threads_activity_idx on public.seo_threads (last_activity_at desc);

create table public.seo_thread_comments (
  id             uuid primary key default gen_random_uuid(),
  thread_id      uuid not null references public.seo_threads (id) on delete cascade,
  order_id       uuid not null references public.seo_orders (id) on delete cascade,
  brand_id       text not null references public.brands (id),
  market_id      uuid,
  body           text not null check (length(body) between 1 and 200000),
  author_id      uuid not null references public.profiles (id),
  author_name    text not null default '',
  author_company text not null default '',
  edited_at      timestamptz,
  deleted_at     timestamptz,
  legacy_id      text,
  created_at     timestamptz not null default now(),
  created_by     uuid,
  updated_at     timestamptz not null default now(),
  updated_by     uuid
);
create index seo_thread_comments_thread_idx on public.seo_thread_comments (thread_id, created_at);
create index seo_thread_comments_activity_idx on public.seo_thread_comments (created_at desc);

create table public.seo_thread_files (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references public.seo_threads (id) on delete cascade,
  comment_id  uuid references public.seo_thread_comments (id) on delete cascade,
  order_id    uuid not null references public.seo_orders (id) on delete cascade,
  brand_id    text not null references public.brands (id),
  market_id   uuid,
  path        text not null unique,
  name        text not null check (length(trim(name)) > 0),
  size_bytes  bigint not null default 0 check (size_bytes between 0 and 26214400),
  mime        text not null default '',
  uploaded_by uuid not null default auth.uid() references public.profiles (id),
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
create index seo_thread_files_thread_idx on public.seo_thread_files (thread_id);

create table public.seo_thread_subscribers (
  thread_id    uuid not null references public.seo_threads (id) on delete cascade,
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  brand_id     text not null references public.brands (id),
  display_name text not null default '',
  company      text not null default '',
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  primary key (thread_id, profile_id)
);
create index seo_thread_subscribers_profile_idx on public.seo_thread_subscribers (profile_id);

create table public.seo_thread_reads (
  thread_id    uuid not null references public.seo_threads (id) on delete cascade,
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (thread_id, profile_id)
);

-- Outbox for the email service (P3): one row per person to tell. Nothing reads it in the browser but the recipient.
create table public.seo_notifications (
  id           uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  thread_id    uuid not null references public.seo_threads (id) on delete cascade,
  comment_id   uuid references public.seo_thread_comments (id) on delete cascade,
  brand_id     text not null references public.brands (id),
  kind         text not null check (kind in ('new_thread', 'new_comment')),
  created_at   timestamptz not null default now(),
  sent_at      timestamptz,
  error        text
);
create index seo_notifications_unsent_idx on public.seo_notifications (created_at) where sent_at is null;
create index seo_notifications_recipient_idx on public.seo_notifications (recipient_id);

-- Copies: brand/market/order from the parent; author name and company on insert.
create or replace function app.seo_fill_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.seo_threads;
begin
  if tg_table_name = 'seo_threads' then
    select o.brand_id, o.market_id into new.brand_id, new.market_id from public.seo_orders o where o.id = new.order_id;
  else
    select * into v_t from public.seo_threads where id = new.thread_id;
    new.order_id := v_t.order_id;
    new.brand_id := v_t.brand_id;
    new.market_id := v_t.market_id;
  end if;
  if tg_op = 'INSERT' and tg_table_name in ('seo_threads', 'seo_thread_comments') then
    new.author_id := coalesce(auth.uid(), new.author_id);
    new.author_name := coalesce((select coalesce(nullif(p.display_name, ''), p.full_name)
                                 from public.profiles p where p.id = new.author_id), '');
    new.author_company := coalesce(app.seo_company_of(new.author_id), '');
  end if;
  return new;
end $$;

-- Subscribers: names copied; on a private message only WebStix staff.
create or replace function app.seo_fill_subscriber() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.seo_threads;
begin
  select * into v_t from public.seo_threads where id = new.thread_id;
  if v_t.is_private and not app.seo_is_webstix_staff(new.profile_id) then
    raise exception 'Private messages are for WebStix staff only' using errcode = '42501';
  end if;
  new.brand_id := v_t.brand_id;
  new.display_name := coalesce((select coalesce(nullif(p.display_name, ''), p.full_name)
                                from public.profiles p where p.id = new.profile_id), '');
  new.company := coalesce(app.seo_company_of(new.profile_id), '');
  return new;
end $$;

-- The outbox follows the same rule, whoever writes it.
create or replace function app.seo_guard_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select t.is_private from public.seo_threads t where t.id = new.thread_id)
     and not app.seo_is_webstix_staff(new.recipient_id) then
    raise exception 'Private messages are for WebStix staff only' using errcode = '42501';
  end if;
  return new;
end $$;

create trigger seo_threads_fill before insert or update on public.seo_threads
  for each row execute function app.seo_fill_message();
create trigger seo_thread_comments_fill before insert or update on public.seo_thread_comments
  for each row execute function app.seo_fill_message();
create trigger seo_thread_files_fill before insert or update on public.seo_thread_files
  for each row execute function app.seo_fill_message();
create trigger seo_thread_subscribers_fill before insert on public.seo_thread_subscribers
  for each row execute function app.seo_fill_subscriber();
create trigger seo_notifications_guard before insert on public.seo_notifications
  for each row execute function app.seo_guard_notification();

do $$
declare t text;
begin
  foreach t in array array['seo_threads', 'seo_thread_comments', 'seo_thread_files'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function app.touch()', t || '_touch', t);
    perform app.enable_audit(format('public.%I', t)::regclass);
  end loop;
  foreach t in array array['seo_threads', 'seo_thread_comments', 'seo_thread_files', 'seo_thread_subscribers',
                           'seo_thread_reads', 'seo_notifications'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
grant update (title, body, edited_at) on public.seo_threads to authenticated;
grant update (body, edited_at) on public.seo_thread_comments to authenticated;
grant insert, delete on public.seo_thread_files, public.seo_thread_subscribers to authenticated;

-- -----------------------------------------------------------------------------
-- Access
-- -----------------------------------------------------------------------------
create or replace function app.seo_can_see_thread(p_thread uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.seo_threads t
                 where t.id = p_thread and t.deleted_at is null
                   and (not t.is_private or app.seo_is_webstix_staff())
                   and app.seo_can_see_order(t.order_id))
$$;

-- May I delete this message/comment/file? My own; a Super Admin any. (p_brand/p_market: kept for a later
-- moderator permission.)
create or replace function app.seo_can_moderate(p_author uuid, p_brand text, p_market uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_author = auth.uid() or app.is_super_admin()
$$;

create policy seo_threads_read on public.seo_threads for select to authenticated
  using (deleted_at is null and (not is_private or (select app.seo_is_webstix_staff()))
         and app.seo_can_see_order(order_id));
create policy seo_threads_update on public.seo_threads for update to authenticated
  using (author_id = (select auth.uid()) and app.seo_can_see_thread(id))
  with check (author_id = (select auth.uid()));

create policy seo_thread_comments_read on public.seo_thread_comments for select to authenticated
  using (deleted_at is null and app.seo_can_see_thread(thread_id));
create policy seo_thread_comments_update on public.seo_thread_comments for update to authenticated
  using (author_id = (select auth.uid()) and app.seo_can_see_thread(thread_id))
  with check (author_id = (select auth.uid()));

create policy seo_thread_files_read on public.seo_thread_files for select to authenticated
  using (app.seo_can_see_thread(thread_id));
create policy seo_thread_files_insert on public.seo_thread_files for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and app.seo_can_see_thread(thread_id)
              and path like brand_id || '/' || order_id || '/' || thread_id || '/%');
create policy seo_thread_files_delete on public.seo_thread_files for delete to authenticated
  using (app.seo_can_see_thread(thread_id) and app.seo_can_moderate(uploaded_by, brand_id, market_id));

create policy seo_thread_subscribers_read on public.seo_thread_subscribers for select to authenticated
  using (app.seo_can_see_thread(thread_id));
create policy seo_thread_subscribers_insert on public.seo_thread_subscribers for insert to authenticated
  with check (profile_id = (select auth.uid()) and app.seo_can_see_thread(thread_id));
create policy seo_thread_subscribers_delete on public.seo_thread_subscribers for delete to authenticated
  using (profile_id = (select auth.uid()));

create policy seo_thread_reads_read on public.seo_thread_reads for select to authenticated
  using (profile_id = (select auth.uid()));
create policy seo_notifications_read on public.seo_notifications for select to authenticated
  using (recipient_id = (select auth.uid()));

-- -----------------------------------------------------------------------------
-- RPCs
-- -----------------------------------------------------------------------------
-- New message. p_notify: people on the order to subscribe and tell (on a private message, WebStix staff only;
-- anyone else is skipped). The author is always subscribed.
create or replace function public.seo_post_thread(p_order uuid, p_title text, p_body text, p_private boolean,
                                                  p_notify uuid[] default '{}') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not app.seo_can_see_order(p_order) then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if coalesce(p_private, false) and not app.seo_is_webstix_staff() then
    raise exception 'Only WebStix staff can post private messages' using errcode = '42501';
  end if;
  if nullif(trim(coalesce(p_title, '')), '') is null then raise exception 'Give the message a title' using errcode = '22023'; end if;
  insert into public.seo_threads (order_id, title, body, is_private, author_id)
  values (p_order, trim(p_title), coalesce(p_body, ''), coalesce(p_private, false), auth.uid())
  returning id into v_id;

  insert into public.seo_thread_subscribers (thread_id, profile_id)
  select v_id, x.id from (
    select auth.uid() as id
    union
    select m.profile_id from public.seo_order_members m
     where m.order_id = p_order and m.profile_id = any (coalesce(p_notify, '{}'))
       and (not coalesce(p_private, false) or app.seo_is_webstix_staff(m.profile_id))
  ) x
  join public.profiles p on p.id = x.id and p.status = 'active'
  on conflict do nothing;

  insert into public.seo_notifications (recipient_id, thread_id, brand_id, kind)
  select s.profile_id, v_id, s.brand_id, 'new_thread' from public.seo_thread_subscribers s
   where s.thread_id = v_id and s.profile_id <> auth.uid();
  return v_id;
end $$;

-- New comment: subscribes me, moves the message up, tells the other subscribers.
create or replace function public.seo_post_comment(p_thread uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not app.seo_can_see_thread(p_thread) then raise exception 'Message not found' using errcode = 'P0002'; end if;
  if nullif(trim(coalesce(p_body, '')), '') is null then raise exception 'Write a comment first' using errcode = '22023'; end if;
  insert into public.seo_thread_comments (thread_id, body, author_id) values (p_thread, p_body, auth.uid())
  returning id into v_id;
  insert into public.seo_thread_subscribers (thread_id, profile_id) values (p_thread, auth.uid()) on conflict do nothing;
  update public.seo_threads set last_activity_at = now(), comment_count = comment_count + 1 where id = p_thread;
  insert into public.seo_notifications (recipient_id, thread_id, comment_id, brand_id, kind)
  select s.profile_id, p_thread, v_id, s.brand_id, 'new_comment' from public.seo_thread_subscribers s
    join public.profiles p on p.id = s.profile_id and p.status = 'active'
   where s.thread_id = p_thread and s.profile_id <> auth.uid();
  insert into public.seo_thread_reads (thread_id, profile_id, last_read_at) values (p_thread, auth.uid(), now())
  on conflict (thread_id, profile_id) do update set last_read_at = excluded.last_read_at;
  return v_id;
end $$;

-- Subscribe people on the order to a message (the "Notify" list after posting). Same rules as posting.
create or replace function public.seo_subscribe(p_thread uuid, p_people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.seo_threads;
begin
  if not app.seo_can_see_thread(p_thread) then raise exception 'Message not found' using errcode = 'P0002'; end if;
  select * into v_t from public.seo_threads where id = p_thread;
  insert into public.seo_thread_subscribers (thread_id, profile_id)
  select p_thread, m.profile_id from public.seo_order_members m
    join public.profiles p on p.id = m.profile_id and p.status = 'active'
   where m.order_id = v_t.order_id and m.profile_id = any (coalesce(p_people, '{}'))
     and (not v_t.is_private or app.seo_is_webstix_staff(m.profile_id))
  on conflict do nothing;
end $$;

create or replace function public.seo_delete_thread(p_thread uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.seo_threads;
begin
  select * into v_t from public.seo_threads where id = p_thread;
  if v_t.id is null or not app.seo_can_see_thread(p_thread) then raise exception 'Message not found' using errcode = 'P0002'; end if;
  if not app.seo_can_moderate(v_t.author_id, v_t.brand_id, v_t.market_id) then
    raise exception 'You can only delete your own messages' using errcode = '42501';
  end if;
  update public.seo_threads set deleted_at = now() where id = p_thread;
end $$;

create or replace function public.seo_delete_comment(p_comment uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_c public.seo_thread_comments;
begin
  select * into v_c from public.seo_thread_comments where id = p_comment and deleted_at is null;
  if v_c.id is null or not app.seo_can_see_thread(v_c.thread_id) then raise exception 'Comment not found' using errcode = 'P0002'; end if;
  if not app.seo_can_moderate(v_c.author_id, v_c.brand_id, v_c.market_id) then
    raise exception 'You can only delete your own comments' using errcode = '42501';
  end if;
  update public.seo_thread_comments set deleted_at = now() where id = p_comment;
  update public.seo_threads set comment_count = greatest(0, comment_count - 1) where id = v_c.thread_id;
end $$;

create or replace function public.seo_mark_read(p_thread uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.seo_can_see_thread(p_thread) then return; end if;
  insert into public.seo_thread_reads (thread_id, profile_id, last_read_at) values (p_thread, auth.uid(), now())
  on conflict (thread_id, profile_id) do update set last_read_at = excluded.last_read_at;
end $$;

-- The client's contacts for the People card: who has a portal login, who could be invited (has an email).
create or replace function public.seo_order_client_options(p_order uuid)
returns table (contact_id uuid, name text, email text, profile_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.seo_can_work_order(p_order) then return; end if;
  return query
    select c.id, trim(c.first_name || ' ' || c.last_name), c.email, p.id
    from public.contacts c
    join public.seo_orders o on o.id = p_order and o.organization_id = c.organization_id
    left join public.profiles p on p.id = c.profile_id and p.status = 'active' and p.kind = 'client'
    where c.deleted_at is null
    order by 2;
end $$;

-- What the invite Edge Function needs to invite a client contact to an order (null when not allowed).
create or replace function public.seo_client_invite_target(p_order uuid, p_contact uuid)
returns table (email text, full_name text, brand_id text, organization_id uuid, role_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.seo_can_work_order(p_order) then return; end if;
  return query
    select c.email, trim(c.first_name || ' ' || c.last_name), o.brand_id, o.organization_id,
           (select r.id from public.roles r where r.brand_id = o.brand_id and r.key = 'client_user')
    from public.contacts c
    join public.seo_orders o on o.id = p_order and o.organization_id = c.organization_id
    where c.id = p_contact and c.deleted_at is null and c.email is not null and c.profile_id is null;
end $$;

revoke execute on function public.seo_post_thread(uuid, text, text, boolean, uuid[]), public.seo_post_comment(uuid, text),
  public.seo_subscribe(uuid, uuid[]), public.seo_delete_thread(uuid), public.seo_delete_comment(uuid),
  public.seo_mark_read(uuid), public.seo_order_client_options(uuid), public.seo_client_invite_target(uuid, uuid),
  app.seo_is_webstix_staff(uuid), app.seo_company_of(uuid), app.seo_can_see_order(uuid), app.seo_can_see_thread(uuid),
  app.seo_can_moderate(uuid, text, uuid) from public, anon;
grant execute on function public.seo_post_thread(uuid, text, text, boolean, uuid[]), public.seo_post_comment(uuid, text),
  public.seo_subscribe(uuid, uuid[]), public.seo_delete_thread(uuid), public.seo_delete_comment(uuid),
  public.seo_mark_read(uuid), public.seo_order_client_options(uuid), public.seo_client_invite_target(uuid, uuid),
  app.seo_is_webstix_staff(uuid), app.seo_company_of(uuid), app.seo_can_see_order(uuid), app.seo_can_see_thread(uuid),
  app.seo_can_moderate(uuid, text, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Files: private bucket "seo-messages", <brand>/<order>/<thread>/<uuid>-<name>, 25 MB each
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit) values ('seo-messages', 'seo-messages', false, 26214400)
on conflict (id) do nothing;

create or replace function app.seo_message_file_ok(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_parts  text[] := string_to_array(p_name, '/');
  v_thread uuid;
begin
  if array_length(v_parts, 1) < 4 then return false; end if;
  begin v_thread := v_parts[3]::uuid; exception when others then return false; end;
  return exists (select 1 from public.seo_threads t
                 where t.id = v_thread and t.brand_id = v_parts[1] and t.order_id::text = v_parts[2])
         and app.seo_can_see_thread(v_thread);
end $$;
revoke execute on function app.seo_message_file_ok(text) from public, anon;
grant execute on function app.seo_message_file_ok(text) to authenticated;

create policy seo_messages_read on storage.objects for select to authenticated
  using (bucket_id = 'seo-messages' and app.seo_message_file_ok(name));
create policy seo_messages_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'seo-messages' and app.seo_message_file_ok(name));
create policy seo_messages_delete on storage.objects for delete to authenticated
  using (bucket_id = 'seo-messages' and owner = (select auth.uid()) and app.seo_message_file_ok(name));

-- -----------------------------------------------------------------------------
-- Live updates; the old one-box messages become one message per order
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.seo_threads, public.seo_thread_comments;
  end if;
end $$;

do $$
declare
  r record;
  v_id uuid;
begin
  for r in select order_id, min(created_at) as first_at,
                  (array_agg(author_id order by created_at))[1] as first_author
             from public.seo_order_messages group by order_id loop
    insert into public.seo_threads (order_id, title, body, author_id, created_at, last_activity_at)
    values (r.order_id, 'Messages', '', r.first_author, r.first_at, r.first_at)
    returning id into v_id;
    insert into public.seo_thread_comments (thread_id, body, author_id, created_at)
    select v_id, '<p>' || replace(replace(replace(replace(m.body, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), e'\n', '<br>') || '</p>',
           m.author_id, m.created_at
    from public.seo_order_messages m where m.order_id = r.order_id order by m.created_at;
    update public.seo_threads t
       set comment_count = (select count(*) from public.seo_thread_comments c where c.thread_id = v_id),
           last_activity_at = (select max(c.created_at) from public.seo_thread_comments c where c.thread_id = v_id)
     where t.id = v_id;
    insert into public.seo_thread_subscribers (thread_id, profile_id)
    select distinct v_id, m.author_id from public.seo_order_messages m where m.order_id = r.order_id
    on conflict do nothing;
  end loop;
end $$;
drop table public.seo_order_messages;
