-- =============================================================================
-- SEO Messages (migration 202612110002_seo_projects_messages): three companies on one order, private messages
-- for Webstix only, client logins see only their own orders' public messages, the email outbox follows the same
-- rule, files follow their message. One transaction, rolled back. Run: npm run db:test.
-- =============================================================================
begin;

-- w1, w2 Webstix staff; m1 Midwest rep (market A); c1 client of X; c2 client of Y (another company)
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-a000-0000000013a1', 'm-w1@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000013a2', 'm-w2@test.local', '{"kind":"staff","brand_id":"webstix"}'),
  ('00000000-0000-4000-a000-0000000013a3', 'm-m1@test.local', '{"kind":"staff","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000013a4', 'm-c1@test.local', '{"kind":"client","brand_id":"midwest"}'),
  ('00000000-0000-4000-a000-0000000013a5', 'm-c2@test.local', '{"kind":"client","brand_id":"midwest"}');
update public.module_brands set enabled = true where module_id = 'seo_projects';

create temp table k (name text primary key, id uuid);
grant all on k to authenticated;
insert into k select 'A', id from (select id from public.markets where brand_id = 'midwest' and is_active order by name limit 1) x;
insert into k values ('X', '00000000-0000-4000-b000-0000000013b1'), ('Y', '00000000-0000-4000-b000-0000000013b2');
insert into public.organizations (id, brand_id, market_id, name) values
  ((select id from k where name = 'X'), 'midwest', (select id from k where name = 'A'), 'M Client X'),
  ((select id from k where name = 'Y'), 'midwest', (select id from k where name = 'A'), 'M Client Y');
update public.profiles set status = 'active', display_name = 'M ' || split_part(email, '@', 1),
       kind = case when email like 'm-c%' then 'client' else 'staff' end,
       organization_id = case email when 'm-c1@test.local' then (select id from k where name = 'X')
                                    when 'm-c2@test.local' then (select id from k where name = 'Y') end
 where email like 'm-%@test.local';
insert into public.user_roles (profile_id, role_id)
select p.id::uuid, r.id from public.roles r
join (values ('00000000-0000-4000-a000-0000000013a1', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000013a2', 'webstix', 'employee'),
             ('00000000-0000-4000-a000-0000000013a3', 'midwest', 'midwest_staff'),
             ('00000000-0000-4000-a000-0000000013a4', 'midwest', 'client_user'),
             ('00000000-0000-4000-a000-0000000013a5', 'midwest', 'client_user')) p(id, brand, key)
  on r.brand_id = p.brand and r.key = p.key;
insert into public.profile_markets (profile_id, market_id) values ('00000000-0000-4000-a000-0000000013a3', (select id from k where name = 'A'));
insert into public.contacts (organization_id, first_name, last_name, email, profile_id) values
  ((select id from k where name = 'X'), 'M', 'Contact One', 'm-c1@test.local', '00000000-0000-4000-a000-0000000013a4'),
  ((select id from k where name = 'X'), 'M', 'No Login', 'm-new@test.local', null);

-- An order for client X in market A (as the migration owner), with w1, w2, m1 and c1 on People.
insert into k select 'camp', id from public.seo_campaigns where brand_id = 'midwest' and name = 'SEO Campaign';
insert into public.seo_estimates (id, brand_id, market_id, organization_id, name, campaign_id, status)
values ('00000000-0000-4000-e000-0000000013e1', 'midwest', (select id from k where name = 'A'), (select id from k where name = 'X'),
        'M Client X', (select id from k where name = 'camp'), 'approved');
insert into public.seo_orders (id, estimate_id, brand_id, market_id, organization_id)
values ('00000000-0000-4000-f000-0000000013f1', '00000000-0000-4000-e000-0000000013e1', 'midwest',
        (select id from k where name = 'A'), (select id from k where name = 'X'));
insert into k values ('o', '00000000-0000-4000-f000-0000000013f1');
insert into public.seo_order_members (order_id, profile_id) values
  ((select id from k where name = 'o'), '00000000-0000-4000-a000-0000000013a1'),
  ((select id from k where name = 'o'), '00000000-0000-4000-a000-0000000013a2'),
  ((select id from k where name = 'o'), '00000000-0000-4000-a000-0000000013a3'),
  ((select id from k where name = 'o'), '00000000-0000-4000-a000-0000000013a4');

do $$
declare ok boolean := false;
begin
  assert (select name from public.seo_orders where id = (select id from k where name = 'o')) = 'M Client X',
    'FAIL 0a: the order carries the client name';
  assert (select kind || ' / ' || company from public.seo_order_members where profile_id = '00000000-0000-4000-a000-0000000013a4')
         = 'client / M Client X', 'FAIL 0b: a client member is shown under the client company';
  begin
    insert into public.seo_order_members (order_id, profile_id) values ((select id from k where name = 'o'), '00000000-0000-4000-a000-0000000013a5');
  exception when others then ok := true; end;
  assert ok, 'FAIL 0c: a login of another client cannot be put on the order';
end $$;

-- ---------- 1. Webstix posts a public and a private message ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a1","aal":"aal1"}';
insert into k select 'pub', public.seo_post_thread((select id from k where name = 'o'), 'M Monthly report', '<p>M public</p>', false,
  array['00000000-0000-4000-a000-0000000013a3', '00000000-0000-4000-a000-0000000013a4']::uuid[]);
insert into k select 'prv', public.seo_post_thread((select id from k where name = 'o'), 'M Internal', '<p>M private</p>', true,
  array['00000000-0000-4000-a000-0000000013a2', '00000000-0000-4000-a000-0000000013a3', '00000000-0000-4000-a000-0000000013a4']::uuid[]);
do $$ begin
  assert (select count(*) from public.seo_thread_subscribers where thread_id = (select id from k where name = 'pub')) = 3,
    'FAIL 1a: public message: author + the two people ticked are subscribed';
  assert (select array_agg(profile_id order by profile_id) from public.seo_thread_subscribers where thread_id = (select id from k where name = 'prv'))
         = array['00000000-0000-4000-a000-0000000013a1', '00000000-0000-4000-a000-0000000013a2']::uuid[],
    'FAIL 1b: private message: Midwest and client people ticked are skipped, Webstix kept';
  assert (select author_company from public.seo_threads where id = (select id from k where name = 'prv')) = (select name from public.brands where id = 'webstix'),
    'FAIL 1c: author company copied';
end $$;
reset role;

do $$ begin
  assert (select count(*) from public.seo_notifications where thread_id = (select id from k where name = 'prv')) = 1
     and not exists (select 1 from public.seo_notifications n join public.profiles p on p.id = n.recipient_id
                     where n.thread_id = (select id from k where name = 'prv') and not (p.kind = 'staff' and p.brand_id = 'webstix')),
    'FAIL 1d: the private message only tells Webstix staff';
  assert (select count(*) from public.seo_notifications where thread_id = (select id from k where name = 'pub')) = 2,
    'FAIL 1e: the public message tells the rep and the client (not the author)';
end $$;
do $$
declare ok boolean := false;
begin
  begin
    insert into public.seo_notifications (recipient_id, thread_id, brand_id, kind)
    values ('00000000-0000-4000-a000-0000000013a4', (select id from k where name = 'prv'), 'midwest', 'new_thread');
  exception when others then ok := true; end;
  assert ok, 'FAIL 1f: nobody (not even the server) can queue a private message for a client';
end $$;

-- ---------- 2. Midwest rep: public yes, private invisible and closed ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a3","aal":"aal1"}';
do $$
declare ok boolean;
begin
  assert exists (select 1 from public.seo_threads where id = (select id from k where name = 'pub')), 'FAIL 2a: rep sees the public message';
  assert not exists (select 1 from public.seo_threads where is_private), 'FAIL 2b: rep does not see private messages';
  assert not exists (select 1 from public.seo_thread_subscribers where thread_id = (select id from k where name = 'prv')), 'FAIL 2c: nor its subscribers';
  assert not app.seo_message_file_ok('midwest/' || (select id from k where name = 'o') || '/' || (select id from k where name = 'prv') || '/x.pdf'),
    'FAIL 2d: nor its files';
  assert app.seo_message_file_ok('midwest/' || (select id from k where name = 'o') || '/' || (select id from k where name = 'pub') || '/x.pdf'),
    'FAIL 2e: public message files are open to the rep';
  ok := false;
  begin perform public.seo_post_thread((select id from k where name = 'o'), 'M rep private', '', true);
  exception when others then ok := true; end;
  assert ok, 'FAIL 2f: a Midwest rep cannot post a private message';
  ok := false;
  begin perform public.seo_post_comment((select id from k where name = 'prv'), 'M sneaky');
  exception when others then ok := true; end;
  assert ok, 'FAIL 2g: nor comment on one';
  ok := false;
  begin insert into public.seo_thread_subscribers (thread_id, profile_id) values ((select id from k where name = 'prv'), '00000000-0000-4000-a000-0000000013a3');
  exception when others then ok := true; end;
  assert ok, 'FAIL 2h: nor subscribe to one';
  update public.seo_threads set title = 'M hijack' where id = (select id from k where name = 'pub');
  assert (select title from public.seo_threads where id = (select id from k where name = 'pub')) = 'M Monthly report',
    'FAIL 2i: only the author edits a message';
  ok := false;
  begin perform public.seo_delete_thread((select id from k where name = 'pub'));
  exception when others then ok := true; end;
  assert ok, 'FAIL 2j: a rep cannot delete someone else''s message';
  perform public.seo_post_comment((select id from k where name = 'pub'), '<p>M from Midwest</p>');
end $$;
reset role;

-- ---------- 3. Client c1: their order, public messages only, talks but does not run the order ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a4","aal":"aal1"}';
do $$
declare ok boolean;
begin
  assert (select count(*) from public.seo_orders) = 1, 'FAIL 3a: the client sees their order';
  assert not exists (select 1 from public.seo_estimates), 'FAIL 3b: but no estimate (pricing stays staff-only)';
  assert not exists (select 1 from public.seo_estimate_items), 'FAIL 3c: nor its lines';
  assert (select count(*) from public.seo_threads) = 1 and not exists (select 1 from public.seo_threads where is_private),
    'FAIL 3d: only the public message';
  assert (select count(*) from public.seo_thread_comments) = 1, 'FAIL 3e: and its comment from Midwest';
  assert (select count(*) from public.seo_order_members) = 4, 'FAIL 3f: and who is on the order';
  perform public.seo_post_comment((select id from k where name = 'pub'), '<p>M thanks</p>');
  assert (select comment_count from public.seo_threads where id = (select id from k where name = 'pub')) = 2, 'FAIL 3g: the client comments';
  ok := false;
  begin perform public.seo_post_thread((select id from k where name = 'o'), 'M client private', '', true);
  exception when others then ok := true; end;
  assert ok, 'FAIL 3h: a client cannot post a private message';
  ok := false;
  begin insert into public.seo_order_reports (order_id, name, url) values ((select id from k where name = 'o'), 'M fake', 'https://x.example');
  exception when others then ok := true; end;
  assert ok, 'FAIL 3i: a client cannot add report links';
  ok := false;
  begin insert into public.seo_order_members (order_id, profile_id) values ((select id from k where name = 'o'), '00000000-0000-4000-a000-0000000013a5');
  exception when others then ok := true; end;
  assert ok, 'FAIL 3j: a client cannot add people';
  assert not exists (select 1 from public.seo_order_client_options((select id from k where name = 'o'))), 'FAIL 3k: nor list the contacts';
  assert not exists (select 1 from public.seo_notifications where thread_id = (select id from k where name = 'prv')), 'FAIL 3l: no private outbox rows';
  perform public.seo_mark_read((select id from k where name = 'prv'));
  assert not exists (select 1 from public.seo_thread_reads where thread_id = (select id from k where name = 'prv')), 'FAIL 3m: marking a private message read does nothing';
end $$;
reset role;

-- ---------- 4. Client c2 (another company): nothing ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a5","aal":"aal1"}';
do $$
declare ok boolean := false;
begin
  assert not exists (select 1 from public.seo_orders), 'FAIL 4a: another client sees no order';
  assert not exists (select 1 from public.seo_threads), 'FAIL 4b: nor messages';
  begin perform public.seo_post_comment((select id from k where name = 'pub'), 'M hello');
  exception when others then ok := true; end;
  assert ok, 'FAIL 4c: nor comments on them';
end $$;
reset role;

-- ---------- 5. Webstix: sees both; staff list the client's contacts ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a2","aal":"aal1"}';
do $$ begin
  assert (select count(*) from public.seo_threads where order_id = (select id from k where name = 'o')) = 2, 'FAIL 5a: Webstix sees both messages';
  assert (select count(*) from public.seo_order_client_options((select id from k where name = 'o'))) = 2, 'FAIL 5b: contacts listed for People';
  assert (select count(*) from public.seo_client_invite_target((select id from k where name = 'o'),
            (select id from public.contacts where email = 'm-new@test.local'))) = 1, 'FAIL 5c: a contact without a login can be invited';
  assert (select count(*) from public.seo_client_invite_target((select id from k where name = 'o'),
            (select id from public.contacts where email = 'm-c1@test.local'))) = 0, 'FAIL 5d: one with a login is not re-invited';
end $$;
reset role;

-- ---------- 6. Conversations: replies (one level), mentions, reactions (migration 202612120002) ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a4","aal":"aal1"}';
insert into k select 'top', id from public.seo_thread_comments where body = '<p>M from Midwest</p>';
insert into k select 'r1', public.seo_post_comment((select id from k where name = 'pub'), '<p>M reply one</p>',
  (select id from k where name = 'top'), array['00000000-0000-4000-a000-0000000013a2']::uuid[]);
insert into k select 'r2', public.seo_post_comment((select id from k where name = 'pub'), '<p>M reply two</p>',
  (select id from k where name = 'r1'));
do $$
declare ok boolean := false;
begin
  assert (select parent_id from public.seo_thread_comments where id = (select id from k where name = 'r1')) = (select id from k where name = 'top'),
    'FAIL 6a: a reply hangs under the comment';
  assert (select parent_id from public.seo_thread_comments where id = (select id from k where name = 'r2')) = (select id from k where name = 'top'),
    'FAIL 6b: a reply to a reply joins the same conversation (one level)';
  assert public.seo_toggle_reaction((select id from k where name = 'pub'), null, 'thumbs_up'), 'FAIL 6c: the client reacts to the message';
  assert public.seo_toggle_reaction((select id from k where name = 'pub'), (select id from k where name = 'top'), 'check'), 'FAIL 6d: and to a comment';
  assert (select count(*) from public.seo_thread_reactions) = 2, 'FAIL 6e: and sees both reactions';
  assert not public.seo_toggle_reaction((select id from k where name = 'pub'), null, 'thumbs_up'), 'FAIL 6f: a second click takes it back';
  assert (select count(*) from public.seo_thread_reactions) = 1, 'FAIL 6g: so one is left';
  begin perform public.seo_toggle_reaction((select id from k where name = 'pub'), null, 'skull');
  exception when others then ok := true; end;
  assert ok, 'FAIL 6h: only the listed reactions'; ok := false;
  begin perform public.seo_toggle_reaction((select id from k where name = 'prv'), null, 'heart');
  exception when others then ok := true; end;
  assert ok, 'FAIL 6i: the client cannot react to a private message'; ok := false;
  begin
    insert into public.seo_thread_reactions (thread_id, profile_id, emoji)
    values ((select id from k where name = 'pub'), '00000000-0000-4000-a000-0000000013a4', 'heart');
  exception when others then ok := true; end;
  assert ok, 'FAIL 6j: reactions are written only through seo_toggle_reaction'; ok := false;
  begin perform public.seo_post_comment((select id from k where name = 'pub'), '<p>M x</p>', gen_random_uuid());
  exception when others then ok := true; end;
  assert ok, 'FAIL 6k: no reply to a comment that does not exist';
end $$;
reset role;

-- Webstix mentions the client on a private message: the client is neither subscribed nor told.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a1","aal":"aal1"}';
insert into k select 'pc', public.seo_post_comment((select id from k where name = 'prv'), '<p>M @client</p>', null,
  array['00000000-0000-4000-a000-0000000013a4']::uuid[]);
insert into k select 'two', public.seo_post_comment((select id from k where name = 'pub'), '<p>M two args still work</p>');
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a5","aal":"aal1"}';
do $$ begin
  assert not exists (select 1 from public.seo_thread_reactions), 'FAIL 6l: another client sees no reactions';
end $$;
reset role;

do $$ begin
  assert exists (select 1 from public.seo_thread_subscribers where thread_id = (select id from k where name = 'pub')
                   and profile_id = '00000000-0000-4000-a000-0000000013a2'), 'FAIL 6m: a mentioned person is subscribed';
  assert (select kind from public.seo_notifications where comment_id = (select id from k where name = 'r1')
            and recipient_id = '00000000-0000-4000-a000-0000000013a2') = 'mention', 'FAIL 6n: and told they were mentioned';
  assert (select kind from public.seo_notifications where comment_id = (select id from k where name = 'r1')
            and recipient_id = '00000000-0000-4000-a000-0000000013a3') = 'reply', 'FAIL 6o: the comment author is told about the reply';
  assert not exists (select 1 from public.seo_notifications where comment_id = (select id from k where name = 'pc')
            and recipient_id = '00000000-0000-4000-a000-0000000013a4'), 'FAIL 6p: a client mentioned on a private message is not told';
  assert not exists (select 1 from public.seo_thread_subscribers where thread_id = (select id from k where name = 'prv')
            and profile_id = '00000000-0000-4000-a000-0000000013a4'), 'FAIL 6q: nor subscribed';
  assert (select parent_id from public.seo_thread_comments where id = (select id from k where name = 'two')) is null,
    'FAIL 6r: a plain comment has no parent';
end $$;

-- ---------- 7. Mark done, who shared a report, who opened it ----------
-- (migration 202612120003)
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a4","aal":"aal1"}';
do $$ declare ok boolean := false; begin
  begin perform public.seo_set_thread_done((select id from k where name = 'pub'), true);
  exception when others then ok := true; end;
  assert ok, 'FAIL 7a: a client cannot mark a conversation done';
end $$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a3","aal":"aal1"}';
select public.seo_set_thread_done((select id from k where name = 'pub'), true);
do $$ begin
  assert (select resolved_at is not null and resolved_by = '00000000-0000-4000-a000-0000000013a3'
            from public.seo_threads where id = (select id from k where name = 'pub')), 'FAIL 7b: staff on the order mark it done';
end $$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a4","aal":"aal1"}';
select public.seo_post_comment((select id from k where name = 'pub'), '<p>M one more thing</p>');
do $$ begin
  assert (select resolved_at is null from public.seo_threads where id = (select id from k where name = 'pub')),
    'FAIL 7c: a new comment reopens a conversation that was done';
end $$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a1","aal":"aal1"}';
insert into public.seo_order_reports (order_id, name, url)
values ((select id from k where name = 'o'), 'M January report', 'https://r.example/m1');
insert into k select 'rep', id from public.seo_order_reports where name = 'M January report';
do $$ begin
  assert (select shared_by_name from public.seo_order_reports where id = (select id from k where name = 'rep')) = 'M m-w1',
    'FAIL 7d: a report remembers who shared it';
end $$;
select public.seo_report_opened((select id from k where name = 'rep'));  -- staff opening does not count
do $$ begin
  assert not exists (select 1 from public.seo_report_views), 'FAIL 7e: staff opening a report is not a client open';
end $$;
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a5","aal":"aal1"}';
select public.seo_report_opened((select id from k where name = 'rep'));  -- another client's login: not theirs to open
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a4","aal":"aal1"}';
select public.seo_report_opened((select id from k where name = 'rep'));
select public.seo_report_opened((select id from k where name = 'rep'));
do $$ begin
  assert (select count(*) from public.seo_report_views) = 0, 'FAIL 7f: a client does not read the open log';
end $$;
reset role;

do $$ begin
  assert (select count(*) from public.seo_report_views) = 1, 'FAIL 7g: one row per client, however often they open it (and not another client)';
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-a000-0000000013a3","aal":"aal1"}';
do $$ begin
  assert (select display_name from public.seo_report_views) = 'M m-c1', 'FAIL 7h: staff on the project see who opened it';
end $$;
reset role;

select '013_seo_messages PASSED';
rollback;
