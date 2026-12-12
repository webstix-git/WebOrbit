-- =============================================================================
-- SEO projects: three small additions for the project page. All additive (existing calls and columns unchanged).
--   1. Conversations can be marked done by staff, and reopen on their own when anyone replies.
--   2. A monthly report remembers who shared it (name copied, like comments do).
--   3. A report remembers when a client first opened it, so staff can tell "seen" from "not seen yet".
-- =============================================================================

-- ---------- 1. Done ----------
alter table public.seo_threads
  add column resolved_at timestamptz,
  add column resolved_by uuid references public.profiles (id) on delete set null;
create index seo_threads_open_idx on public.seo_threads (order_id) where resolved_at is null and deleted_at is null;

-- Staff on the order mark a conversation done, or reopen it. Clients cannot.
create or replace function public.seo_set_thread_done(p_thread uuid, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid;
begin
  if not app.seo_can_see_thread(p_thread) then raise exception 'Message not found' using errcode = 'P0002'; end if;
  select t.order_id into v_order from public.seo_threads t where t.id = p_thread;
  if not app.seo_can_work_order(v_order) then
    raise exception 'Only staff on the project can mark a conversation done' using errcode = '42501';
  end if;
  update public.seo_threads
     set resolved_at = case when p_done then now() end,
         resolved_by = case when p_done then auth.uid() end
   where id = p_thread;
end $$;

-- A new comment reopens a conversation that was marked done.
create or replace function app.seo_reopen_on_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.seo_threads set resolved_at = null, resolved_by = null
   where id = new.thread_id and resolved_at is not null;
  return new;
end $$;
create trigger seo_thread_comments_reopen after insert on public.seo_thread_comments
  for each row execute function app.seo_reopen_on_comment();

-- ---------- 2. Who shared a report ----------
alter table public.seo_order_reports add column shared_by_name text not null default '';
update public.seo_order_reports r
   set shared_by_name = coalesce((select coalesce(nullif(p.display_name, ''), p.full_name)
                                    from public.profiles p where p.id = r.created_by), '');

create or replace function app.seo_fill_report() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.shared_by_name := coalesce((select coalesce(nullif(p.display_name, ''), p.full_name)
                                      from public.profiles p where p.id = auth.uid()), '');
  end if;
  return new;
end $$;
create trigger seo_order_reports_sharer before insert on public.seo_order_reports
  for each row execute function app.seo_fill_report();

-- ---------- 3. Client opened a report ----------
create table public.seo_report_views (
  id              uuid primary key default gen_random_uuid(),
  report_id       uuid not null references public.seo_order_reports (id) on delete cascade,
  order_id        uuid not null references public.seo_orders (id) on delete cascade,
  brand_id        text not null references public.brands (id),
  market_id       uuid,
  profile_id      uuid not null references public.profiles (id) on delete cascade,
  display_name    text not null default '',
  first_opened_at timestamptz not null default now(),
  last_opened_at  timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  unique (report_id, profile_id)
);
create index seo_report_views_order_idx on public.seo_report_views (order_id);

create or replace function app.seo_fill_report_view() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select o.id, o.brand_id, o.market_id into new.order_id, new.brand_id, new.market_id
    from public.seo_order_reports r join public.seo_orders o on o.id = r.order_id where r.id = new.report_id;
  new.display_name := coalesce((select coalesce(nullif(p.display_name, ''), p.full_name)
                                  from public.profiles p where p.id = new.profile_id), '');
  return new;
end $$;
create trigger seo_report_views_fill before insert on public.seo_report_views
  for each row execute function app.seo_fill_report_view();
create trigger seo_report_views_touch before insert or update on public.seo_report_views
  for each row execute function app.touch();
select app.enable_audit('public.seo_report_views'::regclass);

alter table public.seo_report_views enable row level security;
grant select on public.seo_report_views to authenticated;
-- Staff on the project see who opened what. A client sees nothing here (not even their own colleagues' opens).
create policy seo_report_views_read on public.seo_report_views for select to authenticated
  using (app.seo_can_work_order(order_id));

-- A client calls this when they open a report. Staff opening it (to check the link) does not count.
create or replace function public.seo_report_opened(p_report uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.kind = 'client') then return; end if;
  if not exists (select 1 from public.seo_order_reports r where r.id = p_report and app.seo_can_see_order(r.order_id)) then
    return;
  end if;
  insert into public.seo_report_views (report_id, profile_id) values (p_report, auth.uid())
  on conflict (report_id, profile_id) do update set last_opened_at = now();
end $$;

revoke execute on function public.seo_set_thread_done(uuid, boolean), public.seo_report_opened(uuid) from public, anon;
grant execute on function public.seo_set_thread_done(uuid, boolean), public.seo_report_opened(uuid) to authenticated;
