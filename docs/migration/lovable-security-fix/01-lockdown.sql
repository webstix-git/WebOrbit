-- Step 1: lock-down that can run today, with no change to the Lovable app.
-- Run in the SQL editor of the LIVE Lovable project, in one go. Safe to re-run.
-- Effect on the app: token links (no login) stop showing stored logins, website leads and the contact
-- block on questionnaires until step 2. Logged-in users are not affected.
begin;

-- 1a. Policies that let anyone read or change data without knowing a token.
drop policy if exists "Public can view contacts for questionnaires" on public.contacts;
drop policy if exists "Public can update dns wizard by token" on public.dns_wizard_submissions;
drop policy if exists "Portal guest read form_endpoints via domain token" on public.form_endpoints;
drop policy if exists "Portal guest read form_submissions via domain token" on public.form_submissions;
drop policy if exists "Public can view login_domains via domain token" on public.login_domains;
drop policy if exists "Public can view logins via domain token" on public.logins;

-- 1b. Staff-only functions that anyone could call (they check nothing about the caller).
--     Signed-in users keep them; anonymous visitors lose them.
revoke execute on function public._log_leave_activity(_application_id uuid, _event_type text, _actor_id uuid, _note text, _metadata jsonb) from public, anon;
grant execute on function public._log_leave_activity(_application_id uuid, _event_type text, _actor_id uuid, _note text, _metadata jsonb) to authenticated, service_role;
revoke execute on function public.create_project_from_template(_name text, _description text, _template_id uuid, _organization_id uuid, _status_id uuid, _created_by uuid, _members jsonb) from public, anon;
grant execute on function public.create_project_from_template(_name text, _description text, _template_id uuid, _organization_id uuid, _status_id uuid, _created_by uuid, _members jsonb) to authenticated, service_role;
revoke execute on function public.create_project_from_template(_name text, _description text, _template_id uuid, _organization_id uuid, _status_id uuid, _created_by uuid, _members jsonb, _market text) from public, anon;
grant execute on function public.create_project_from_template(_name text, _description text, _template_id uuid, _organization_id uuid, _status_id uuid, _created_by uuid, _members jsonb, _market text) to authenticated, service_role;
revoke execute on function public.get_auth_context(_user_id uuid) from public, anon;
grant execute on function public.get_auth_context(_user_id uuid) to authenticated, service_role;
revoke execute on function public.get_chat_sender_profiles(_conversation_id uuid) from public, anon;
grant execute on function public.get_chat_sender_profiles(_conversation_id uuid) to authenticated, service_role;
revoke execute on function public.get_internal_profiles() from public, anon;
grant execute on function public.get_internal_profiles() to authenticated, service_role;
revoke execute on function public.get_leave_notification_recipients(_department_id uuid, _event text) from public, anon;
grant execute on function public.get_leave_notification_recipients(_department_id uuid, _event text) to authenticated, service_role;
revoke execute on function public.get_webstix_internal_profiles() from public, anon;
grant execute on function public.get_webstix_internal_profiles() to authenticated, service_role;
revoke execute on function public.get_webstix_internal_profiles_all() from public, anon;
grant execute on function public.get_webstix_internal_profiles_all() to authenticated, service_role;
revoke execute on function public.rollup_analytics_for_day(_day date) from public, anon;
grant execute on function public.rollup_analytics_for_day(_day date) to authenticated, service_role;
revoke execute on function public.run_analytics_nightly() from public, anon;
grant execute on function public.run_analytics_nightly() to authenticated, service_role;

commit;
