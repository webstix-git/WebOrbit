-- SEO Messages: people invited to the portal (status "invited" until their first sign-in) can be on an order's
-- People, be subscribed and be notified, so the invite and the first message reach them. Deactivated people never.
-- Same functions as 202612110002 with that one rule changed.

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
      if v_p.id is null or v_p.status = 'deactivated' then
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
  join public.profiles p on p.id = x.id and p.status <> 'deactivated'
  on conflict do nothing;

  insert into public.seo_notifications (recipient_id, thread_id, brand_id, kind)
  select s.profile_id, v_id, s.brand_id, 'new_thread' from public.seo_thread_subscribers s
   where s.thread_id = v_id and s.profile_id <> auth.uid();
  return v_id;
end $$;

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
    join public.profiles p on p.id = s.profile_id and p.status <> 'deactivated'
   where s.thread_id = p_thread and s.profile_id <> auth.uid();
  insert into public.seo_thread_reads (thread_id, profile_id, last_read_at) values (p_thread, auth.uid(), now())
  on conflict (thread_id, profile_id) do update set last_read_at = excluded.last_read_at;
  return v_id;
end $$;

create or replace function public.seo_subscribe(p_thread uuid, p_people uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.seo_threads;
begin
  if not app.seo_can_see_thread(p_thread) then raise exception 'Message not found' using errcode = 'P0002'; end if;
  select * into v_t from public.seo_threads where id = p_thread;
  insert into public.seo_thread_subscribers (thread_id, profile_id)
  select p_thread, m.profile_id from public.seo_order_members m
    join public.profiles p on p.id = m.profile_id and p.status <> 'deactivated'
   where m.order_id = v_t.order_id and m.profile_id = any (coalesce(p_people, '{}'))
     and (not v_t.is_private or app.seo_is_webstix_staff(m.profile_id))
  on conflict do nothing;
end $$;

-- The client's contacts for the People card, with whether their login is still an open invitation.
drop function public.seo_order_client_options(uuid);
create function public.seo_order_client_options(p_order uuid)
returns table (contact_id uuid, name text, email text, profile_id uuid, invited boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.seo_can_work_order(p_order) then return; end if;
  return query
    select c.id, trim(c.first_name || ' ' || c.last_name), c.email, p.id, p.status = 'invited'
    from public.contacts c
    join public.seo_orders o on o.id = p_order and o.organization_id = c.organization_id
    left join public.profiles p on p.id = c.profile_id and p.status <> 'deactivated' and p.kind = 'client'
    where c.deleted_at is null
    order by 2;
end $$;
revoke execute on function public.seo_order_client_options(uuid) from public, anon;
grant execute on function public.seo_order_client_options(uuid) to authenticated;
