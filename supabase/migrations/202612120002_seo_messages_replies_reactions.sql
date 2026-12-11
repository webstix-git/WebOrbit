-- =============================================================================
-- SEO messages: conversations (Disqus/Basecamp-style).
--   1. Reply to a comment. One level only: a reply to a reply joins the same conversation under the first comment.
--   2. Reactions on the message and on comments (a quick "seen / agreed" instead of a "noted" comment).
--   3. @mentions: the people mentioned are subscribed and told, as long as they are on the project and may see it.
-- The email outbox gets two new kinds: 'reply' (someone answered your comment) and 'mention'.
-- Existing calls keep working: seo_post_comment(p_thread, p_body) still posts a plain comment.
-- =============================================================================

-- ---------- 1. Replies ----------
alter table public.seo_thread_comments
  add column parent_id uuid references public.seo_thread_comments (id) on delete cascade;
create index seo_thread_comments_parent_idx on public.seo_thread_comments (parent_id) where parent_id is not null;

alter table public.seo_notifications drop constraint seo_notifications_kind_check;
alter table public.seo_notifications
  add constraint seo_notifications_kind_check check (kind in ('new_thread', 'new_comment', 'reply', 'mention'));

-- ---------- 2. Reactions ----------
create table public.seo_thread_reactions (
  id           uuid primary key default gen_random_uuid(),
  thread_id    uuid not null references public.seo_threads (id) on delete cascade,
  -- null: a reaction on the message itself
  comment_id   uuid references public.seo_thread_comments (id) on delete cascade,
  order_id     uuid not null references public.seo_orders (id) on delete cascade,
  brand_id     text not null references public.brands (id),
  market_id    uuid,
  profile_id   uuid not null references public.profiles (id) on delete cascade,
  display_name text not null default '',
  company      text not null default '',
  emoji        text not null check (emoji in ('thumbs_up', 'heart', 'party', 'eyes', 'check', 'pray')),
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid
);
create unique index seo_thread_reactions_one_idx on public.seo_thread_reactions
  (thread_id, coalesce(comment_id, '00000000-0000-0000-0000-000000000000'::uuid), profile_id, emoji);
create index seo_thread_reactions_profile_idx on public.seo_thread_reactions (profile_id);

-- Brand, market and order come from the message (same trigger as comments and files).
create trigger seo_thread_reactions_fill before insert or update on public.seo_thread_reactions
  for each row execute function app.seo_fill_message();
create trigger seo_thread_reactions_touch before insert or update on public.seo_thread_reactions
  for each row execute function app.touch();
select app.enable_audit('public.seo_thread_reactions'::regclass);

alter table public.seo_thread_reactions enable row level security;
grant select on public.seo_thread_reactions to authenticated;
-- Whoever may see the message sees its reactions. Writes only through seo_toggle_reaction.
create policy seo_thread_reactions_read on public.seo_thread_reactions for select to authenticated
  using (app.seo_can_see_thread(thread_id));

-- Add or take back my reaction. Returns true when it is now on.
create or replace function public.seo_toggle_reaction(p_thread uuid, p_comment uuid, p_emoji text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not app.seo_can_see_thread(p_thread) then raise exception 'Message not found' using errcode = 'P0002'; end if;
  if p_comment is not null and not exists (
    select 1 from public.seo_thread_comments c where c.id = p_comment and c.thread_id = p_thread and c.deleted_at is null
  ) then
    raise exception 'Comment not found' using errcode = 'P0002';
  end if;
  if p_emoji is null or p_emoji not in ('thumbs_up', 'heart', 'party', 'eyes', 'check', 'pray') then
    raise exception 'Unknown reaction' using errcode = '22023';
  end if;
  delete from public.seo_thread_reactions r
   where r.thread_id = p_thread and r.comment_id is not distinct from p_comment
     and r.profile_id = auth.uid() and r.emoji = p_emoji;
  if found then return false; end if;
  insert into public.seo_thread_reactions (thread_id, comment_id, profile_id, display_name, company, emoji)
  values (p_thread, p_comment, auth.uid(),
          coalesce((select coalesce(nullif(p.display_name, ''), p.full_name) from public.profiles p where p.id = auth.uid()), ''),
          coalesce(app.seo_company_of(auth.uid()), ''), p_emoji);
  return true;
end $$;

-- ---------- 3. Comments with a reply target and mentions ----------
drop function public.seo_post_comment(uuid, text);
create function public.seo_post_comment(p_thread uuid, p_body text, p_parent uuid default null, p_mentions uuid[] default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_t public.seo_threads;
  v_id uuid;
  v_parent uuid;
  v_parent_author uuid;
  v_mentioned uuid[];
begin
  if not app.seo_can_see_thread(p_thread) then raise exception 'Message not found' using errcode = 'P0002'; end if;
  if nullif(trim(coalesce(p_body, '')), '') is null then raise exception 'Write a comment first' using errcode = '22023'; end if;
  select * into v_t from public.seo_threads where id = p_thread;

  -- Replies stay one level deep: answering a reply joins its conversation.
  if p_parent is not null then
    select coalesce(c.parent_id, c.id), c.author_id into v_parent, v_parent_author
      from public.seo_thread_comments c
     where c.id = p_parent and c.thread_id = p_thread and c.deleted_at is null;
    if v_parent is null then
      raise exception 'The comment you are replying to was deleted' using errcode = 'P0002';
    end if;
  end if;

  insert into public.seo_thread_comments (thread_id, body, author_id, parent_id) values (p_thread, p_body, auth.uid(), v_parent)
  returning id into v_id;
  insert into public.seo_thread_subscribers (thread_id, profile_id) values (p_thread, auth.uid()) on conflict do nothing;

  -- Mentions count only for people on the project who may see the message (never a client on a private one).
  select coalesce(array_agg(distinct m.profile_id), '{}') into v_mentioned
    from public.seo_order_members m
    join public.profiles p on p.id = m.profile_id and p.status <> 'deactivated'
   where m.order_id = v_t.order_id and m.profile_id = any (coalesce(p_mentions, '{}'))
     and m.profile_id <> auth.uid()
     and (not v_t.is_private or app.seo_is_webstix_staff(m.profile_id));
  insert into public.seo_thread_subscribers (thread_id, profile_id)
  select p_thread, x from unnest(v_mentioned) x on conflict do nothing;

  update public.seo_threads set last_activity_at = now(), comment_count = comment_count + 1 where id = p_thread;

  insert into public.seo_notifications (recipient_id, thread_id, comment_id, brand_id, kind)
  select s.profile_id, p_thread, v_id, s.brand_id,
         case when s.profile_id = any (v_mentioned) then 'mention'
              when s.profile_id = v_parent_author then 'reply'
              else 'new_comment' end
    from public.seo_thread_subscribers s
    join public.profiles p on p.id = s.profile_id and p.status <> 'deactivated'
   where s.thread_id = p_thread and s.profile_id <> auth.uid();

  insert into public.seo_thread_reads (thread_id, profile_id, last_read_at) values (p_thread, auth.uid(), now())
  on conflict (thread_id, profile_id) do update set last_read_at = excluded.last_read_at;
  return v_id;
end $$;

revoke execute on function public.seo_post_comment(uuid, text, uuid, uuid[]), public.seo_toggle_reaction(uuid, uuid, text)
  from public, anon;
grant execute on function public.seo_post_comment(uuid, text, uuid, uuid[]), public.seo_toggle_reaction(uuid, uuid, text)
  to authenticated;

-- Live: reactions appear for everyone on the message without reloading.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.seo_thread_reactions;
  end if;
end $$;
