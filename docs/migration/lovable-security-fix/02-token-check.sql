-- Step 2: token links check the token. Run ONLY after the Lovable app sends the token in the
-- x-access-token header (see README.md in this folder). Before that, token links stop working.
begin;

-- The token a token link sends, or null. PostgREST exposes request headers as JSON (lower-case names).
create or replace function public.request_token() returns text
language sql stable set search_path = ''
as $$ select nullif(coalesce(current_setting('request.headers', true), '{}')::json ->> 'x-access-token', '') $$;
grant execute on function public.request_token() to anon, authenticated;

-- A domain is visible to a report link only for the report whose token was sent. security definer, like the
-- old is_domain_in_published_report(), so the domains and seo_reports policies do not call each other.
create or replace function public.is_domain_in_token_report(_domain_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.seo_reports sr
                     where sr.domain_id = _domain_id and sr.status = 'published'
                       and sr.access_token = public.request_token()) $$;
grant execute on function public.is_domain_in_token_report(uuid) to anon, authenticated;

-- Every anonymous policy now compares the token instead of checking that one exists.
alter policy "Public can view dns wizard by token" on public.dns_wizard_submissions using ((access_token = (select public.request_token())));
alter policy "Public can insert edit request items" on public.domain_edit_request_items with check (((EXISTS ( SELECT 1 FROM (domain_edit_requests r JOIN domains d ON ((d.id = r.domain_id))) WHERE ((r.id = domain_edit_request_items.request_id) AND (d.portal_access_token = (select public.request_token()))))) AND (auth.uid() IS NULL)));
alter policy "Public can insert edit requests by token" on public.domain_edit_requests with check (((EXISTS ( SELECT 1 FROM domains d WHERE ((d.id = domain_edit_requests.domain_id) AND (d.portal_access_token = (select public.request_token()))))) AND (auth.uid() IS NULL)));
alter policy "Public can view domain_services via domain token" on public.domain_services using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM domains d WHERE ((d.id = domain_services.domain_id) AND (d.portal_access_token = (select public.request_token())))))));
alter policy "Public can view domains for published reports" on public.domains
  using ((auth.uid() IS NULL) AND public.is_domain_in_token_report(id));
alter policy "Public can view domains by portal token" on public.domains using (((portal_access_token = (select public.request_token())) AND (auth.uid() IS NULL)));
alter policy "Public can view estimate_prospects by token" on public.estimate_prospects using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM estimates e WHERE ((e.id = estimate_prospects.estimate_id) AND (e.access_token = (select public.request_token())))))));
alter policy "Public can view estimates by token" on public.estimates using (((access_token = (select public.request_token())) AND (auth.uid() IS NULL)));
alter policy "Public can approve estimates" on public.estimates using ((access_token = (select public.request_token()))) with check ((status = ANY (ARRAY['approved'::text, 'rejected'::text])));
alter policy "Public can delete file_uploads" on public.file_uploads using ((((link_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_links ql WHERE (ql.id = file_uploads.link_id) AND (ql.access_token = (select public.request_token()))))) OR ((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_assignments qa WHERE (qa.id = file_uploads.assignment_id) AND (qa.access_token = (select public.request_token())))))));
alter policy "Public can insert file_uploads" on public.file_uploads with check ((((link_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_links ql WHERE (ql.id = file_uploads.link_id) AND (ql.access_token = (select public.request_token()))))) OR ((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_assignments qa WHERE (qa.id = file_uploads.assignment_id) AND (qa.access_token = (select public.request_token())))))));
alter policy "Public can view file_uploads" on public.file_uploads using (((link_id IS NOT NULL AND EXISTS (SELECT 1 FROM questionnaire_links ql WHERE ql.id = file_uploads.link_id AND ql.access_token = (select public.request_token()))) OR (assignment_id IS NOT NULL AND EXISTS (SELECT 1 FROM questionnaire_assignments qa WHERE qa.id = file_uploads.assignment_id AND qa.access_token = (select public.request_token())))));
alter policy "Public can view org via domain token" on public.organizations using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM domains d WHERE ((d.organization_id = organizations.id) AND (d.portal_access_token = (select public.request_token())))))));
alter policy "Public can view profiles by invite token" on public.profiles using (((invite_token = (select public.request_token())) AND (invite_status = 'invited'::text)));
alter policy "Public can update profile by invite token" on public.profiles using (((invite_token = (select public.request_token())) AND (invite_status = 'invited'::text)));
alter policy "Public can view proposal_conditions" on public.proposal_conditions using (((auth.uid() IS NULL) AND EXISTS (SELECT 1 FROM proposals p WHERE p.id = proposal_conditions.proposal_id AND p.access_token = (select public.request_token()))));
alter policy "Public can view proposals by token" on public.proposals using (((access_token = (select public.request_token())) AND (auth.uid() IS NULL)));
alter policy "Public can view prospects by estimate token" on public.prospects using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM (estimate_prospects ep JOIN estimates e ON ((e.id = ep.estimate_id))) WHERE ((ep.prospect_id = prospects.id) AND (e.access_token = (select public.request_token())))))));
alter policy "Public can insert assignment_responses" on public.questionnaire_assignment_responses with check (((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_assignments qa WHERE (qa.id = questionnaire_assignment_responses.assignment_id) AND (qa.access_token = (select public.request_token()))))));
alter policy "Public can view assignment_responses" on public.questionnaire_assignment_responses using (EXISTS (SELECT 1 FROM questionnaire_assignments qa WHERE qa.id = questionnaire_assignment_responses.assignment_id AND qa.access_token = (select public.request_token())));
alter policy "Public can update assignment_responses" on public.questionnaire_assignment_responses using (((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_assignments qa WHERE (qa.id = questionnaire_assignment_responses.assignment_id) AND (qa.access_token = (select public.request_token())))))) with check (((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_assignments qa WHERE (qa.id = questionnaire_assignment_responses.assignment_id) AND (qa.access_token = (select public.request_token()))))));
alter policy "Public can view assignments by token" on public.questionnaire_assignments using ((access_token = (select public.request_token())));
alter policy "Public can update assignments" on public.questionnaire_assignments using (((access_token = (select public.request_token())))) with check (((access_token = (select public.request_token()))));
alter policy "Public can view seo_locations for reports with token" on public.seo_locations using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM (seo_report_rankings srr JOIN seo_reports sr ON ((sr.id = srr.report_id))) WHERE ((srr.location_id = seo_locations.id) AND (sr.access_token = (select public.request_token())))))));
alter policy "Public can view published report items by token" on public.seo_report_items using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM (seo_report_sections sec JOIN seo_reports sr ON ((sr.id = sec.report_id))) WHERE ((sec.id = seo_report_items.section_id) AND (sr.access_token = (select public.request_token())))))));
alter policy "Public can view published report rankings by token" on public.seo_report_rankings using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM seo_reports sr WHERE ((sr.id = seo_report_rankings.report_id) AND (sr.access_token = (select public.request_token())))))));
alter policy "Public can view published report sections by token" on public.seo_report_sections using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM seo_reports sr WHERE ((sr.id = seo_report_sections.report_id) AND (sr.access_token = (select public.request_token())))))));
alter policy "Anyone can insert seo_report_views" on public.seo_report_views with check (((report_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM seo_reports sr WHERE ((sr.id = seo_report_views.report_id) AND (sr.access_token = (select public.request_token())))))));
alter policy "Public can view reports by token" on public.seo_reports using (((access_token = (select public.request_token())) AND (auth.uid() IS NULL)));
alter policy "Public can view services via domain token" on public.services using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM (domain_services ds JOIN domains d ON ((d.id = ds.domain_id))) WHERE ((ds.service_id = services.id) AND (d.portal_access_token = (select public.request_token())))))));

-- Restore, with the token, what step 1 closed. Stored logins stay closed to token links for good:
-- clients see them after signing in ("Customers can view org domain logins").
drop policy if exists "Portal guest read form_endpoints via domain token" on public.form_endpoints;
create policy "Portal guest read form_endpoints via domain token" on public.form_endpoints for select to anon
  using (domain_id in (select d.id from public.domains d where d.portal_access_token = (select public.request_token())));
drop policy if exists "Portal guest read form_submissions via domain token" on public.form_submissions;
create policy "Portal guest read form_submissions via domain token" on public.form_submissions for select to anon
  using (form_id in (select fe.id from public.form_endpoints fe join public.domains d on d.id = fe.domain_id
                     where d.portal_access_token = (select public.request_token())));
drop policy if exists "Public can view contacts for questionnaires" on public.contacts;
create policy "Public can view contacts for questionnaires" on public.contacts for select to anon
  using (exists (select 1 from public.questionnaire_assignments qa
                 where qa.contact_id = contacts.id and qa.access_token = (select public.request_token())));
drop policy if exists "Public can update dns wizard by token" on public.dns_wizard_submissions;
create policy "Public can update dns wizard by token" on public.dns_wizard_submissions for update to anon
  using (access_token = (select public.request_token())) with check (access_token = (select public.request_token()));

commit;
