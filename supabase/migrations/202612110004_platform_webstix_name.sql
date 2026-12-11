-- =============================================================================
-- The brand is spelled "Webstix" (not "WebStix"). Renames the brand and every label copied from it, and the
-- messages in the SEO functions that named it. Logic uses the brand id 'webstix', so no rule changes.
-- User-written content (task names, comments) and the audit history are left as they were written.
-- =============================================================================

update public.brands set name = 'Webstix' where id = 'webstix';
update public.roles set description = replace(description, 'WebStix', 'Webstix') where description like '%WebStix%';
update public.seo_proposal_templates set title = replace(title, 'WebStix', 'Webstix') where title like '%WebStix%';

-- Company labels copied onto SEO rows when written (app.seo_company_of returns the brand name).
update public.seo_order_members      set company        = 'Webstix' where company        = 'WebStix';
update public.seo_threads            set author_company = 'Webstix' where author_company = 'WebStix';
update public.seo_thread_comments    set author_company = 'Webstix' where author_company = 'WebStix';
update public.seo_thread_subscribers set company        = 'Webstix' where company        = 'WebStix';

-- Error messages people can see (toasts). Same bodies, only the spelling changes.
do $$
declare f regprocedure;
begin
  foreach f in array array[
    'public.seo_post_thread(uuid, text, text, boolean, uuid[])'::regprocedure,
    'app.seo_fill_child()'::regprocedure,
    'app.seo_fill_subscriber()'::regprocedure,
    'app.seo_guard_notification()'::regprocedure
  ] loop
    execute replace(pg_get_functiondef(f), 'WebStix', 'Webstix');
  end loop;
end $$;
