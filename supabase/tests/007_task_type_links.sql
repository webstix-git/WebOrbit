-- =============================================================================
-- Task types (task_categories) carry the module they link to. Guards the seed in 202612070011.
-- One transaction, rolled back. Run: npm run db:test.
-- =============================================================================
begin;

do $$ begin
  assert (select links_to from public.task_categories where brand_id = 'webstix' and name = 'Project') = 'projects',
    'FAIL 1: Project links to projects';
  assert (select links_to from public.task_categories where brand_id = 'webstix' and name = 'Ticket') = 'tickets',
    'FAIL 2: Ticket links to tickets';
  assert (select links_to from public.task_categories where brand_id = 'webstix' and name = 'SEO') = 'seo',
    'FAIL 3: SEO links to seo';
  assert (select count(*) from public.task_categories where links_to is not null
          and name not in ('Project', 'Ticket', 'SEO')) = 0, 'FAIL 4: only the three types link';
end $$;

do $$ begin
  begin
    update public.task_categories set links_to = 'nope' where name = 'Project';
    raise exception 'FAIL 5: bad links_to accepted';
  exception when check_violation then null;
  end;
end $$;

select 'ALL TASK TYPE LINK TESTS PASSED' as result;
rollback;
