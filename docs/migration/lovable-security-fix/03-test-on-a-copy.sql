-- Test for steps 1 and 2. Rebuilds the affected Lovable tables and their real policies in a scratch schema
-- (lovtest) with made-up rows, applies both steps, checks what an anonymous visitor sees, and ROLLS BACK.
-- Safe on any Supabase project (it was run on WebOrbit dev, 2026-12-06): ends with ALL LOVABLE FIX TESTS PASSED.
begin;
create schema lovtest;
set local search_path = lovtest;
create type lovtest.app_role as enum ('admin','user','partner','sales_rep','client','manager','employee','customer');
create type lovtest.billing_type as enum ('one_time','monthly','annually','along_with_hosting');
create type lovtest.checklist_run_status as enum ('not_started','in_progress','submitted');
create type lovtest.condition_operator as enum ('lt','gt','eq','lte','gte');
create type lovtest.contact_type as enum ('primary','secondary','other');
create type lovtest.emergency_incident_status as enum ('submitted','acknowledged','in_progress','resolved');
create type lovtest.emergency_password_scope as enum ('all_client','organization_only');
create type lovtest.emergency_schedule_role as enum ('primary','secondary');
create type lovtest.estimate_status as enum ('draft','sent','approved','rejected','upgraded','not_approved');
create type lovtest.feedback_status as enum ('sent','received','working_on_it','completed','on_hold');
create type lovtest.leave_status as enum ('pending','approved','rejected','cancelled','needs_update','no_objection','not_approved');
create type lovtest.notification_type as enum ('questionnaire_completed','seo_report_published','seo_report_feedback','proposal_approved','proposal_rejected','service_renewal_due','domain_expiring','new_comment','seo_report_approval_request','chat_message_new','leave_applied','leave_approved','leave_rejected','leave_cancelled','leave_balance_updated','planner_task_assigned','estimate_note_mention','estimate_note_reminder','leave_needs_update','leave_resubmitted','leave_no_objection','leave_not_approved');
create type lovtest.organization_type as enum ('direct','partner','mwf_la_crosse','mwf_southwest_mi','mwf_south_bend_in','mwf_springfield_mo','mwf_springfield_il','mwf_madison_wi','mwf_eau_claire','mwf');
create type lovtest.planner_activity_event as enum ('created','status_changed','rescheduled','approved_hours_changed','category_changed','deliverable_linked','day_logged','day_updated','time_logged','comment_added','completed','reopened','owner_changed');
create type lovtest.planner_task_status as enum ('not_started','in_progress','on_hold','completed');
create type lovtest.project_member_role as enum ('owner','member','client');
create type lovtest.project_status_type as enum ('open','closed');
create type lovtest.project_type as enum ('client_quick','client_regular','internal');
create type lovtest.proposal_question_type as enum ('radio','checkbox','ai');
create type lovtest.proposal_status as enum ('draft','in_progress','completed','sent','approved','rejected','expired','awaiting','lost');
create type lovtest.question_type as enum ('text','textarea','email','phone','url','number','select','radio','checkbox','file','date');
create type lovtest.questionnaire_status as enum ('pending','in_progress','completed');
create type lovtest.seo_report_item_type as enum ('wysiwyg','image');
create type lovtest.seo_report_status as enum ('draft','pending_review','revision_requested','approved','published');
create type lovtest.service_status as enum ('active','inactive');
create type lovtest.user_status as enum ('active','inactive','deleted');
create type lovtest.vendor_billing_type as enum ('one_time','monthly','annually');
create type lovtest.vendor_category as enum ('design','hosting','marketing','development','communication','analytics','security','others');
create table lovtest.contacts ("id" uuid primary key default gen_random_uuid(), "organization_id" uuid, "first_name" text, "last_name" text, "email" text, "phone" text, "mobile" text, "job_title" text, "is_primary" boolean, "portal_access" boolean, "portal_user_id" uuid, "notes" text, "created_by" uuid, "created_at" timestamptz, "updated_at" timestamptz);
alter table lovtest.contacts enable row level security;
create table lovtest.dns_wizard_submissions ("id" uuid primary key default gen_random_uuid(), "domain" text, "wizard_data" jsonb, "current_step" integer, "status" text, "market" text, "created_by" uuid, "created_at" timestamptz, "updated_at" timestamptz, "assigned_to" uuid, "name" text, "access_token" text);
alter table lovtest.dns_wizard_submissions enable row level security;
create table lovtest.domain_edit_request_items ("id" uuid primary key default gen_random_uuid(), "request_id" uuid, "page_url" text, "edits" text, "file_urls" jsonb, "sort_order" integer, "created_at" timestamptz);
alter table lovtest.domain_edit_request_items enable row level security;
create table lovtest.domain_edit_requests ("id" uuid primary key default gen_random_uuid(), "domain_id" uuid, "author_id" uuid, "status" text, "created_at" timestamptz);
alter table lovtest.domain_edit_requests enable row level security;
create table lovtest.domain_services ("id" uuid primary key default gen_random_uuid(), "domain_id" uuid, "service_id" uuid, "billing_type" lovtest.billing_type, "price" numeric, "start_date" date, "end_date" date, "next_renewal_date" date, "status" lovtest.service_status, "notes" text, "created_at" timestamptz, "updated_at" timestamptz);
alter table lovtest.domain_services enable row level security;
create table lovtest.domains ("id" uuid primary key default gen_random_uuid(), "domain_name" text, "organization_id" uuid, "registrar" text, "expiry_date" date, "is_active" boolean, "notes" text, "created_by" uuid, "created_at" timestamptz, "updated_at" timestamptz, "markup_url" text, "portal_access_token" text, "third_party_dns_hosting" boolean, "dns_hosting_company" text, "dns_hosting_url" text, "dns_hosting_username" text, "dns_hosting_password" text, "dns_hosting_notes" text, "dns_hosting_provider" text, "tracking_site_id" text, "tracking_enabled" boolean, "last_renewed_at" timestamptz, "last_expiry_check_at" timestamptz);
alter table lovtest.domains enable row level security;
create table lovtest.estimate_prospects ("id" uuid primary key default gen_random_uuid(), "estimate_id" uuid, "prospect_id" uuid, "created_at" timestamptz);
alter table lovtest.estimate_prospects enable row level security;
create table lovtest.estimates ("id" uuid primary key default gen_random_uuid(), "name" text, "contact_id" uuid, "organization_id" uuid, "is_single_page" boolean, "industry" text, "pages" jsonb, "features" jsonb, "page_count" integer, "page_cost" numeric, "feature_cost" numeric, "total_cost" numeric, "monthly_payment" numeric, "created_by" uuid, "created_at" timestamptz, "updated_at" timestamptz, "pricing_snapshot" jsonb, "access_token" text, "status" text, "feedback" text, "approved_at" timestamptz, "sent_at" timestamptz, "customer_email" text, "customer_name" text, "cc_recipients" jsonb, "brand" text, "website_url" text, "agreed_terms" jsonb, "signature" text, "signee_name" text, "signee_email" text, "activity_log" jsonb, "pdf_path" text, "upgraded_to_id" uuid, "upgraded_from_id" uuid, "change_visibility" jsonb, "last_reminder_at" timestamptz);
alter table lovtest.estimates enable row level security;
create table lovtest.file_uploads ("id" uuid primary key default gen_random_uuid(), "link_id" uuid, "file_name" text, "file_path" text, "file_type" text, "file_size" integer, "upload_category" text, "created_at" timestamptz, "assignment_id" uuid);
alter table lovtest.file_uploads enable row level security;
create table lovtest.form_endpoints ("id" uuid primary key default gen_random_uuid(), "name" text, "connected_domain" text, "endpoint_token" uuid, "domain_id" uuid, "created_by" uuid, "is_active" boolean, "created_at" timestamptz, "thank_you_url" text, "admin_email" text, "user_email_body" text);
alter table lovtest.form_endpoints enable row level security;
create table lovtest.form_submissions ("id" uuid primary key default gen_random_uuid(), "form_id" uuid, "payload" jsonb, "ip_address" text, "submitted_at" timestamptz, "field_order" text[], "is_read" boolean, "lead_status" text, "lead_value_cents" bigint, "lead_notes" text, "lead_updated_at" timestamptz, "lead_updated_by" uuid);
alter table lovtest.form_submissions enable row level security;
create table lovtest.login_domains ("login_id" uuid, "domain_id" uuid, "created_at" timestamptz, "created_by" uuid);
alter table lovtest.login_domains enable row level security;
create table lovtest.logins ("id" uuid primary key default gen_random_uuid(), "domain_id" uuid, "login_type" text, "name" text, "username" text, "password" text, "url" text, "notes" text, "created_by" uuid, "created_at" timestamptz, "updated_at" timestamptz, "ftp_test_status" text, "ftp_test_last_tested" timestamptz, "ftp_test_error" text);
alter table lovtest.logins enable row level security;
create table lovtest.organizations ("id" uuid primary key default gen_random_uuid(), "name" text, "address" text, "city" text, "state" text, "zip_code" text, "country" text, "phone" text, "website" text, "social_links" jsonb, "type" lovtest.organization_type, "notes" text, "created_by" uuid, "created_at" timestamptz, "updated_at" timestamptz, "location" text, "partner_id" uuid);
alter table lovtest.organizations enable row level security;
create table lovtest.profiles ("id" uuid primary key default gen_random_uuid(), "email" text, "full_name" text, "created_at" timestamptz, "updated_at" timestamptz, "avatar_url" text, "theme_mode" text, "color_theme" text, "designation" text, "market" text, "status" lovtest.user_status, "invite_status" text, "invite_token" text, "invited_at" timestamptz, "invited_by" uuid, "last_sign_in_at" timestamptz, "phone" text, "department_id" uuid, "employee_id" text, "company" text);
alter table lovtest.profiles enable row level security;
create table lovtest.proposal_conditions ("id" uuid primary key default gen_random_uuid(), "proposal_id" uuid, "template_condition_id" uuid, "name" text, "trigger_question_id" uuid, "trigger_option_id" uuid, "operator" lovtest.condition_operator, "threshold" integer, "action_question_id" uuid, "action_option_id" uuid, "is_active" boolean, "created_at" timestamptz);
alter table lovtest.proposal_conditions enable row level security;
create table lovtest.proposals ("id" uuid primary key default gen_random_uuid(), "template_id" uuid, "organization_id" uuid, "contact_id" uuid, "created_by" uuid, "name" text, "access_token" text, "status" lovtest.proposal_status, "total_price" numeric, "feedback" text, "approved_at" timestamptz, "expires_at" timestamptz, "created_at" timestamptz, "updated_at" timestamptz);
alter table lovtest.proposals enable row level security;
create table lovtest.prospects ("id" uuid primary key default gen_random_uuid(), "name" text, "email" text, "phone" text, "address" text, "created_by" uuid, "created_at" timestamptz, "updated_at" timestamptz, "company" text);
alter table lovtest.prospects enable row level security;
create table lovtest.questionnaire_assignment_responses ("id" uuid primary key default gen_random_uuid(), "assignment_id" uuid, "responses" jsonb, "created_at" timestamptz, "updated_at" timestamptz);
alter table lovtest.questionnaire_assignment_responses enable row level security;
create table lovtest.questionnaire_assignments ("id" uuid primary key default gen_random_uuid(), "template_id" uuid, "contact_id" uuid, "domain_id" uuid, "access_token" text, "status" lovtest.questionnaire_status, "assigned_by" uuid, "submitted_at" timestamptz, "last_saved_at" timestamptz, "created_at" timestamptz, "template_snapshot" jsonb, "name" text, "is_draft" boolean, "assigned_at" timestamptz, "notify_user_ids" jsonb, "assigned_user_id" uuid);
alter table lovtest.questionnaire_assignments enable row level security;
create table lovtest.questionnaire_links ("id" uuid primary key default gen_random_uuid(), "customer_id" uuid, "access_token" text, "status" lovtest.questionnaire_status, "created_by" uuid, "created_at" timestamptz, "submitted_at" timestamptz, "last_saved_at" timestamptz);
alter table lovtest.questionnaire_links enable row level security;
create table lovtest.seo_locations ("id" uuid primary key default gen_random_uuid(), "name" text, "sort_order" integer, "is_active" boolean, "created_at" timestamptz);
alter table lovtest.seo_locations enable row level security;
create table lovtest.seo_report_items ("id" uuid primary key default gen_random_uuid(), "section_id" uuid, "template_item_id" uuid, "label" text, "type" lovtest.seo_report_item_type, "content" text, "images" jsonb, "sort_order" integer, "created_at" timestamptz, "updated_at" timestamptz);
alter table lovtest.seo_report_items enable row level security;
create table lovtest.seo_report_rankings ("id" uuid primary key default gen_random_uuid(), "report_id" uuid, "keyword_id" uuid, "keyword_text" text, "initial_rank" integer, "previous_month_rank" integer, "current_rank" integer, "sort_order" integer, "created_at" timestamptz, "updated_at" timestamptz, "location_id" uuid, "is_advanced" boolean, "custom_data" jsonb);
alter table lovtest.seo_report_rankings enable row level security;
create table lovtest.seo_report_sections ("id" uuid primary key default gen_random_uuid(), "report_id" uuid, "template_section_id" uuid, "title" text, "description" text, "is_dynamic" boolean, "sort_order" integer, "created_at" timestamptz, "is_rankings" boolean, "approval_status" text);
alter table lovtest.seo_report_sections enable row level security;
create table lovtest.seo_report_views ("id" uuid primary key default gen_random_uuid(), "report_id" uuid, "viewed_at" timestamptz, "ip_hash" text, "user_agent" text);
alter table lovtest.seo_report_views enable row level security;
create table lovtest.seo_reports ("id" uuid primary key default gen_random_uuid(), "name" text, "template_id" uuid, "domain_id" uuid, "status" lovtest.seo_report_status, "created_by" uuid, "assigned_reviewer" uuid, "scheduled_at" timestamptz, "published_at" timestamptz, "created_at" timestamptz, "updated_at" timestamptz, "access_token" text, "edit_status" text);
alter table lovtest.seo_reports enable row level security;
create table lovtest.services ("id" uuid primary key default gen_random_uuid(), "name" text, "description" text, "image_url" text, "category_id" uuid, "default_price" numeric, "is_active" boolean, "created_at" timestamptz, "updated_at" timestamptz, "default_billing_type" lovtest.billing_type);
alter table lovtest.services enable row level security;
create table lovtest.domain_contacts ("id" uuid primary key default gen_random_uuid(), "domain_id" uuid, "contact_id" uuid, "contact_type" lovtest.contact_type, "created_at" timestamptz);
alter table lovtest.domain_contacts enable row level security;
grant usage on schema lovtest to anon, authenticated;
grant select, insert, update, delete on all tables in schema lovtest to anon, authenticated;
create function lovtest.is_domain_in_published_report(_id uuid) returns boolean language sql as 'select true';
create function lovtest.is_internal_user_cached(_u uuid) returns boolean language sql as 'select false';
create function lovtest._log_leave_activity(_application_id uuid, _event_type text, _actor_id uuid, _note text, _metadata jsonb) returns void language sql as 'select null';
create function lovtest.create_project_from_template(_name text, _description text, _template_id uuid, _organization_id uuid, _status_id uuid, _created_by uuid, _members jsonb) returns void language sql as 'select null';
create function lovtest.create_project_from_template(_name text, _description text, _template_id uuid, _organization_id uuid, _status_id uuid, _created_by uuid, _members jsonb, _market text) returns void language sql as 'select null';
create function lovtest.get_auth_context(_user_id uuid) returns void language sql as 'select null';
create function lovtest.get_chat_sender_profiles(_conversation_id uuid) returns void language sql as 'select null';
create function lovtest.get_internal_profiles() returns void language sql as 'select null';
create function lovtest.get_leave_notification_recipients(_department_id uuid, _event text) returns void language sql as 'select null';
create function lovtest.get_webstix_internal_profiles() returns void language sql as 'select null';
create function lovtest.get_webstix_internal_profiles_all() returns void language sql as 'select null';
create function lovtest.rollup_analytics_for_day(_day date) returns void language sql as 'select null';
create function lovtest.run_analytics_nightly() returns void language sql as 'select null';
create policy "Clients can view own contact" on lovtest.contacts for select to public using ((portal_user_id = auth.uid()));
create policy "Internal users full access" on lovtest.contacts for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view contacts for questionnaires" on lovtest.contacts for select to public using ((auth.uid() IS NULL));
create policy "Public can update dns wizard by token" on lovtest.dns_wizard_submissions for update to anon using (true) with check (true);
create policy "Public can view dns wizard by token" on lovtest.dns_wizard_submissions for select to anon using (true);
create policy "Public can insert edit request items" on lovtest.domain_edit_request_items for insert to anon with check (((EXISTS ( SELECT 1
   FROM (domain_edit_requests r
     JOIN domains d ON ((d.id = r.domain_id)))
  WHERE ((r.id = domain_edit_request_items.request_id) AND (d.portal_access_token IS NOT NULL)))) AND (auth.uid() IS NULL)));
create policy "Public can insert edit requests by token" on lovtest.domain_edit_requests for insert to anon with check (((EXISTS ( SELECT 1
   FROM domains d
  WHERE ((d.id = domain_edit_requests.domain_id) AND (d.portal_access_token IS NOT NULL)))) AND (auth.uid() IS NULL)));
create policy "Clients can view their domain_services" on lovtest.domain_services for select to public using ((EXISTS ( SELECT 1
   FROM ((domains d
     JOIN domain_contacts dc ON ((dc.domain_id = d.id)))
     JOIN contacts c ON ((dc.contact_id = c.id)))
  WHERE ((d.id = domain_services.domain_id) AND (c.portal_user_id = auth.uid())))));
create policy "Customers can view org domain_services" on lovtest.domain_services for select to public using ((EXISTS ( SELECT 1
   FROM (domains d
     JOIN contacts c ON ((c.organization_id = d.organization_id)))
  WHERE ((d.id = domain_services.domain_id) AND (c.portal_user_id = auth.uid())))));
create policy "Internal users full access" on lovtest.domain_services for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view domain_services via domain token" on lovtest.domain_services for select to anon using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM domains d
  WHERE ((d.id = domain_services.domain_id) AND (d.portal_access_token IS NOT NULL))))));
create policy "Clients can view their domains" on lovtest.domains for select to public using ((EXISTS ( SELECT 1
   FROM (domain_contacts dc
     JOIN contacts c ON ((dc.contact_id = c.id)))
  WHERE ((dc.domain_id = domains.id) AND (c.portal_user_id = auth.uid())))));
create policy "Customers can view org domains" on lovtest.domains for select to public using ((EXISTS ( SELECT 1
   FROM contacts c
  WHERE ((c.organization_id = domains.organization_id) AND (c.portal_user_id = auth.uid())))));
create policy "Internal users full access" on lovtest.domains for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view domains by portal token" on lovtest.domains for select to anon using (((portal_access_token IS NOT NULL) AND (auth.uid() IS NULL)));
create policy "Public can view domains for published reports" on lovtest.domains for select to public using (is_domain_in_published_report(id));
create policy "Internal users full access" on lovtest.estimate_prospects for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view estimate_prospects by token" on lovtest.estimate_prospects for select to public using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM estimates e
  WHERE ((e.id = estimate_prospects.estimate_id) AND (e.access_token IS NOT NULL))))));
create policy "Internal users full access" on lovtest.estimates for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can approve estimates" on lovtest.estimates for update to public using ((access_token IS NOT NULL)) with check ((status = ANY (ARRAY['approved'::text, 'rejected'::text])));
create policy "Public can view estimates by token" on lovtest.estimates for select to public using (((access_token IS NOT NULL) AND (auth.uid() IS NULL)));
create policy "Public can delete file_uploads" on lovtest.file_uploads for delete to public using ((((link_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM questionnaire_links ql
  WHERE (ql.id = file_uploads.link_id)))) OR ((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM questionnaire_assignments qa
  WHERE (qa.id = file_uploads.assignment_id))))));
create policy "Public can insert file_uploads" on lovtest.file_uploads for insert to public with check ((((link_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM questionnaire_links ql
  WHERE (ql.id = file_uploads.link_id)))) OR ((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM questionnaire_assignments qa
  WHERE (qa.id = file_uploads.assignment_id))))));
create policy "Public can view file_uploads" on lovtest.file_uploads for select to public using (true);
create policy "Portal guest read form_endpoints via domain token" on lovtest.form_endpoints for select to anon using ((domain_id IN ( SELECT domains.id
   FROM domains
  WHERE (domains.portal_access_token IS NOT NULL))));
create policy "Portal guest read form_submissions via domain token" on lovtest.form_submissions for select to anon using ((form_id IN ( SELECT fe.id
   FROM (form_endpoints fe
     JOIN domains d ON ((d.id = fe.domain_id)))
  WHERE (d.portal_access_token IS NOT NULL))));
create policy "Customers can view org domain login_domains" on lovtest.login_domains for select to public using ((EXISTS ( SELECT 1
   FROM (domains d
     JOIN contacts c ON ((c.organization_id = d.organization_id)))
  WHERE ((d.id = login_domains.domain_id) AND (c.portal_user_id = auth.uid())))));
create policy "Internal users full access on login_domains" on lovtest.login_domains for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view login_domains via domain token" on lovtest.login_domains for select to public using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM domains d
  WHERE ((d.id = login_domains.domain_id) AND (d.portal_access_token IS NOT NULL))))));
create policy "Customers can view org domain logins" on lovtest.logins for select to public using ((EXISTS ( SELECT 1
   FROM (domains d
     JOIN contacts c ON ((c.organization_id = d.organization_id)))
  WHERE ((d.id = logins.domain_id) AND (c.portal_user_id = auth.uid())))));
create policy "Internal users full access" on lovtest.logins for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view logins via domain token" on lovtest.logins for select to anon using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM domains d
  WHERE ((d.id = logins.domain_id) AND (d.portal_access_token IS NOT NULL))))));
create policy "Customers can view their organization" on lovtest.organizations for select to public using ((EXISTS ( SELECT 1
   FROM contacts c
  WHERE ((c.organization_id = organizations.id) AND (c.portal_user_id = auth.uid())))));
create policy "Internal users full access" on lovtest.organizations for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view org via domain token" on lovtest.organizations for select to anon using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM domains d
  WHERE ((d.organization_id = organizations.id) AND (d.portal_access_token IS NOT NULL))))));
create policy "Internal users can update all profiles" on lovtest.profiles for update to public using (is_internal_user_cached(auth.uid()));
create policy "Internal users can view all profiles" on lovtest.profiles for select to public using (is_internal_user_cached(auth.uid()));
create policy "Public can update profile by invite token" on lovtest.profiles for update to public using (((invite_token IS NOT NULL) AND (invite_status = 'invited'::text)));
create policy "Public can view profiles by invite token" on lovtest.profiles for select to public using (((invite_token IS NOT NULL) AND (invite_status = 'invited'::text)));
create policy "Users can update own profile" on lovtest.profiles for update to public using ((auth.uid() = id));
create policy "Users can view own profile" on lovtest.profiles for select to public using ((auth.uid() = id));
create policy "Internal users full access" on lovtest.proposal_conditions for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view proposal_conditions" on lovtest.proposal_conditions for select to public using (true);
create policy "Internal users full access" on lovtest.proposals for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view proposals by token" on lovtest.proposals for select to public using (((access_token IS NOT NULL) AND (auth.uid() IS NULL)));
create policy "Internal users full access" on lovtest.prospects for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view prospects by estimate token" on lovtest.prospects for select to public using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM (estimate_prospects ep
     JOIN estimates e ON ((e.id = ep.estimate_id)))
  WHERE ((ep.prospect_id = prospects.id) AND (e.access_token IS NOT NULL))))));
create policy "Internal users full access" on lovtest.questionnaire_assignment_responses for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can insert assignment_responses" on lovtest.questionnaire_assignment_responses for insert to public with check (((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM questionnaire_assignments qa
  WHERE (qa.id = questionnaire_assignment_responses.assignment_id)))));
create policy "Public can update assignment_responses" on lovtest.questionnaire_assignment_responses for update to public using (((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM questionnaire_assignments qa
  WHERE (qa.id = questionnaire_assignment_responses.assignment_id))))) with check (((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM questionnaire_assignments qa
  WHERE (qa.id = questionnaire_assignment_responses.assignment_id)))));
create policy "Public can view assignment_responses" on lovtest.questionnaire_assignment_responses for select to public using (true);
create policy "Internal users full access" on lovtest.questionnaire_assignments for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can update assignments" on lovtest.questionnaire_assignments for update to public using (((access_token IS NOT NULL) AND (length(access_token) >= 16))) with check (((access_token IS NOT NULL) AND (length(access_token) >= 16)));
create policy "Public can view assignments by token" on lovtest.questionnaire_assignments for select to public using (true);
create policy "Internal users full access" on lovtest.questionnaire_links for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Internal users full access" on lovtest.seo_locations for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view seo_locations for reports with token" on lovtest.seo_locations for select to public using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM (seo_report_rankings srr
     JOIN seo_reports sr ON ((sr.id = srr.report_id)))
  WHERE ((srr.location_id = seo_locations.id) AND (sr.access_token IS NOT NULL))))));
create policy "Customers can view published report items" on lovtest.seo_report_items for select to public using ((EXISTS ( SELECT 1
   FROM (((seo_report_sections sec
     JOIN seo_reports sr ON ((sr.id = sec.report_id)))
     JOIN domains d ON ((sr.domain_id = d.id)))
     JOIN contacts c ON ((c.organization_id = d.organization_id)))
  WHERE ((sec.id = seo_report_items.section_id) AND (sr.status = 'published'::seo_report_status) AND (c.portal_user_id = auth.uid())))));
create policy "Internal users full access" on lovtest.seo_report_items for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view published report items by token" on lovtest.seo_report_items for select to public using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM (seo_report_sections sec
     JOIN seo_reports sr ON ((sr.id = sec.report_id)))
  WHERE ((sec.id = seo_report_items.section_id) AND (sr.access_token IS NOT NULL))))));
create policy "Customers can view published report rankings" on lovtest.seo_report_rankings for select to public using ((EXISTS ( SELECT 1
   FROM ((seo_reports sr
     JOIN domains d ON ((sr.domain_id = d.id)))
     JOIN contacts c ON ((c.organization_id = d.organization_id)))
  WHERE ((sr.id = seo_report_rankings.report_id) AND (sr.status = 'published'::seo_report_status) AND (c.portal_user_id = auth.uid())))));
create policy "Internal users full access" on lovtest.seo_report_rankings for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view published report rankings by token" on lovtest.seo_report_rankings for select to public using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM seo_reports sr
  WHERE ((sr.id = seo_report_rankings.report_id) AND (sr.access_token IS NOT NULL))))));
create policy "Customers can view published report sections" on lovtest.seo_report_sections for select to public using ((EXISTS ( SELECT 1
   FROM ((seo_reports sr
     JOIN domains d ON ((sr.domain_id = d.id)))
     JOIN contacts c ON ((c.organization_id = d.organization_id)))
  WHERE ((sr.id = seo_report_sections.report_id) AND (sr.status = 'published'::seo_report_status) AND (c.portal_user_id = auth.uid())))));
create policy "Internal users full access" on lovtest.seo_report_sections for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view published report sections by token" on lovtest.seo_report_sections for select to public using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM seo_reports sr
  WHERE ((sr.id = seo_report_sections.report_id) AND (sr.access_token IS NOT NULL))))));
create policy "Anyone can insert seo_report_views" on lovtest.seo_report_views for insert to public with check (((report_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM seo_reports sr
  WHERE ((sr.id = seo_report_views.report_id) AND (sr.access_token IS NOT NULL))))));
create policy "Internal users full access" on lovtest.seo_report_views for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Customers can view published reports" on lovtest.seo_reports for select to public using (((status = 'published'::seo_report_status) AND (EXISTS ( SELECT 1
   FROM (domains d
     JOIN contacts c ON ((c.organization_id = d.organization_id)))
  WHERE ((d.id = seo_reports.domain_id) AND (c.portal_user_id = auth.uid()))))));
create policy "Internal users full access" on lovtest.seo_reports for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view reports by token" on lovtest.seo_reports for select to public using (((access_token IS NOT NULL) AND (auth.uid() IS NULL)));
create policy "Authenticated can view services" on lovtest.services for select to public using ((auth.uid() IS NOT NULL));
create policy "Internal users full access" on lovtest.services for all to public using (is_internal_user_cached(auth.uid())) with check (is_internal_user_cached(auth.uid()));
create policy "Public can view services via domain token" on lovtest.services for select to anon using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1
   FROM (domain_services ds
     JOIN domains d ON ((d.id = ds.domain_id)))
  WHERE ((ds.service_id = services.id) AND (d.portal_access_token IS NOT NULL))))));
-- two clients, A and B, each with a domain token, a login, a lead, a contact with a questionnaire, an estimate, a report
insert into lovtest.organizations (id, name) values ('00000000-0000-4000-a000-00000000000a','Org A'),('00000000-0000-4000-a000-00000000000b','Org B');
insert into lovtest.domains (id, domain_name, organization_id, portal_access_token) values
 ('00000000-0000-4000-d000-00000000000a','a.test','00000000-0000-4000-a000-00000000000a','tokA-domain-xxxxxxxxxxxxxxxx'),
 ('00000000-0000-4000-d000-00000000000b','b.test','00000000-0000-4000-a000-00000000000b','tokB-domain-xxxxxxxxxxxxxxxx');
insert into lovtest.logins (domain_id, password) select id, 'x' from lovtest.domains;
insert into lovtest.form_endpoints (id, domain_id) values ('00000000-0000-4000-f000-00000000000a','00000000-0000-4000-d000-00000000000a'),('00000000-0000-4000-f000-00000000000b','00000000-0000-4000-d000-00000000000b');
insert into lovtest.form_submissions (form_id) values ('00000000-0000-4000-f000-00000000000a'),('00000000-0000-4000-f000-00000000000b');
insert into lovtest.contacts (id, organization_id, email) values ('00000000-0000-4000-c000-00000000000a','00000000-0000-4000-a000-00000000000a','a@x.test'),('00000000-0000-4000-c000-00000000000b','00000000-0000-4000-a000-00000000000b','b@x.test');
insert into lovtest.questionnaire_assignments (contact_id, access_token) values ('00000000-0000-4000-c000-00000000000a','tokA-quest-xxxxxxxxxxxxxxxxx'),('00000000-0000-4000-c000-00000000000b','tokB-quest-xxxxxxxxxxxxxxxxx');
insert into lovtest.estimates (access_token, status) values ('tokA-est-xxxxxxxxxxxxxxxxxxx','sent'),('tokB-est-xxxxxxxxxxxxxxxxxxx','sent');
insert into lovtest.seo_reports (domain_id, access_token, status) values ('00000000-0000-4000-d000-00000000000a','tokA-seo-xxxxxxxxxxxxxxxxxxx','published'),('00000000-0000-4000-d000-00000000000b','tokB-seo-xxxxxxxxxxxxxxxxxxx','published');
insert into lovtest.profiles (id, invite_token, invite_status) values (gen_random_uuid(),'tokA-inv-xxxxxxxxxxxxxxxxxxx','invited'),(gen_random_uuid(),'tokB-inv-xxxxxxxxxxxxxxxxxxx','invited');
insert into lovtest.dns_wizard_submissions (access_token) values ('tokA-dns-xxxxxxxxxxxxxxxxxxx'),('tokB-dns-xxxxxxxxxxxxxxxxxxx');

-- 0. today: anonymous visitor with no token reads everything
set local role anon;
do $$ begin
  assert (select count(*) from lovtest.logins) = 2, 'FAIL 0a: expected the leak to reproduce (logins)';
  assert (select count(*) from lovtest.contacts) = 2, 'FAIL 0b: contacts leak';
  assert (select count(*) from lovtest.form_submissions) = 2, 'FAIL 0c: leads leak';
  assert (select count(*) from lovtest.domains) = 2, 'FAIL 0d: domains leak';
  assert has_function_privilege('lovtest.get_internal_profiles()', 'execute'), 'FAIL 0e: function open';
end $$;
reset role;
-- Step 1: lock-down that can run today, with no change to the Lovable app.
-- Run in the SQL editor of the LIVE Lovable project, in one go. Safe to re-run.
-- Effect on the app: token links (no login) stop showing stored logins, website leads and the contact
-- block on questionnaires until step 2. Logged-in users are not affected.

-- 1a. Policies that let anyone read or change data without knowing a token.
drop policy if exists "Public can view contacts for questionnaires" on lovtest.contacts;
drop policy if exists "Public can update dns wizard by token" on lovtest.dns_wizard_submissions;
drop policy if exists "Portal guest read form_endpoints via domain token" on lovtest.form_endpoints;
drop policy if exists "Portal guest read form_submissions via domain token" on lovtest.form_submissions;
drop policy if exists "Public can view login_domains via domain token" on lovtest.login_domains;
drop policy if exists "Public can view logins via domain token" on lovtest.logins;

-- 1b. Staff-only functions that anyone could call (they check nothing about the caller).
--     Signed-in users keep them; anonymous visitors lose them.
revoke execute on function lovtest._log_leave_activity(_application_id uuid, _event_type text, _actor_id uuid, _note text, _metadata jsonb) from public, anon;
grant execute on function lovtest._log_leave_activity(_application_id uuid, _event_type text, _actor_id uuid, _note text, _metadata jsonb) to authenticated, service_role;
revoke execute on function lovtest.create_project_from_template(_name text, _description text, _template_id uuid, _organization_id uuid, _status_id uuid, _created_by uuid, _members jsonb) from public, anon;
grant execute on function lovtest.create_project_from_template(_name text, _description text, _template_id uuid, _organization_id uuid, _status_id uuid, _created_by uuid, _members jsonb) to authenticated, service_role;
revoke execute on function lovtest.create_project_from_template(_name text, _description text, _template_id uuid, _organization_id uuid, _status_id uuid, _created_by uuid, _members jsonb, _market text) from public, anon;
grant execute on function lovtest.create_project_from_template(_name text, _description text, _template_id uuid, _organization_id uuid, _status_id uuid, _created_by uuid, _members jsonb, _market text) to authenticated, service_role;
revoke execute on function lovtest.get_auth_context(_user_id uuid) from public, anon;
grant execute on function lovtest.get_auth_context(_user_id uuid) to authenticated, service_role;
revoke execute on function lovtest.get_chat_sender_profiles(_conversation_id uuid) from public, anon;
grant execute on function lovtest.get_chat_sender_profiles(_conversation_id uuid) to authenticated, service_role;
revoke execute on function lovtest.get_internal_profiles() from public, anon;
grant execute on function lovtest.get_internal_profiles() to authenticated, service_role;
revoke execute on function lovtest.get_leave_notification_recipients(_department_id uuid, _event text) from public, anon;
grant execute on function lovtest.get_leave_notification_recipients(_department_id uuid, _event text) to authenticated, service_role;
revoke execute on function lovtest.get_webstix_internal_profiles() from public, anon;
grant execute on function lovtest.get_webstix_internal_profiles() to authenticated, service_role;
revoke execute on function lovtest.get_webstix_internal_profiles_all() from public, anon;
grant execute on function lovtest.get_webstix_internal_profiles_all() to authenticated, service_role;
revoke execute on function lovtest.rollup_analytics_for_day(_day date) from public, anon;
grant execute on function lovtest.rollup_analytics_for_day(_day date) to authenticated, service_role;
revoke execute on function lovtest.run_analytics_nightly() from public, anon;
grant execute on function lovtest.run_analytics_nightly() to authenticated, service_role;

set local role anon;
do $$ begin
  assert (select count(*) from lovtest.logins) = 0, 'FAIL 1a: logins still readable';
  assert (select count(*) from lovtest.login_domains) = 0, 'FAIL 1b';
  assert (select count(*) from lovtest.contacts) = 0, 'FAIL 1c: contacts still readable';
  assert (select count(*) from lovtest.form_submissions) = 0, 'FAIL 1d: leads still readable';
  assert not has_function_privilege('lovtest.get_internal_profiles()', 'execute'), 'FAIL 1e: function still callable';
  assert (select count(*) from lovtest.domains) = 2, 'FAIL 1f: step 1 should not yet change token pages';
end $$;
reset role;
do $$ begin assert has_function_privilege('authenticated', 'lovtest.get_internal_profiles()', 'execute'), 'FAIL 1g: signed-in users lost the function'; end $$;
-- Step 2: token links check the token. Run ONLY after the Lovable app sends the token in the
-- x-access-token header (see README.md in this folder). Before that, token links stop working.

-- The token a token link sends, or null. PostgREST exposes request headers as JSON (lower-case names).
create or replace function lovtest.request_token() returns text
language sql stable set search_path = ''
as $$ select nullif(coalesce(current_setting('request.headers', true), '{}')::json ->> 'x-access-token', '') $$;
grant execute on function lovtest.request_token() to anon, authenticated;

-- A domain is visible to a report link only for the report whose token was sent. security definer, like the
-- old is_domain_in_published_report(), so the domains and seo_reports policies do not call each other.
create or replace function lovtest.is_domain_in_token_report(_domain_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from lovtest.seo_reports sr
                     where sr.domain_id = _domain_id and sr.status = 'published'
                       and sr.access_token = lovtest.request_token()) $$;
grant execute on function lovtest.is_domain_in_token_report(uuid) to anon, authenticated;

-- Every anonymous policy now compares the token instead of checking that one exists.
alter policy "Public can view dns wizard by token" on lovtest.dns_wizard_submissions using ((access_token = (select lovtest.request_token())));
alter policy "Public can insert edit request items" on lovtest.domain_edit_request_items with check (((EXISTS ( SELECT 1 FROM (domain_edit_requests r JOIN domains d ON ((d.id = r.domain_id))) WHERE ((r.id = domain_edit_request_items.request_id) AND (d.portal_access_token = (select lovtest.request_token()))))) AND (auth.uid() IS NULL)));
alter policy "Public can insert edit requests by token" on lovtest.domain_edit_requests with check (((EXISTS ( SELECT 1 FROM domains d WHERE ((d.id = domain_edit_requests.domain_id) AND (d.portal_access_token = (select lovtest.request_token()))))) AND (auth.uid() IS NULL)));
alter policy "Public can view domain_services via domain token" on lovtest.domain_services using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM domains d WHERE ((d.id = domain_services.domain_id) AND (d.portal_access_token = (select lovtest.request_token())))))));
alter policy "Public can view domains for published reports" on lovtest.domains
  using ((auth.uid() IS NULL) AND lovtest.is_domain_in_token_report(id));
alter policy "Public can view domains by portal token" on lovtest.domains using (((portal_access_token = (select lovtest.request_token())) AND (auth.uid() IS NULL)));
alter policy "Public can view estimate_prospects by token" on lovtest.estimate_prospects using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM estimates e WHERE ((e.id = estimate_prospects.estimate_id) AND (e.access_token = (select lovtest.request_token())))))));
alter policy "Public can view estimates by token" on lovtest.estimates using (((access_token = (select lovtest.request_token())) AND (auth.uid() IS NULL)));
alter policy "Public can approve estimates" on lovtest.estimates using ((access_token = (select lovtest.request_token()))) with check ((status = ANY (ARRAY['approved'::text, 'rejected'::text])));
alter policy "Public can delete file_uploads" on lovtest.file_uploads using ((((link_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_links ql WHERE (ql.id = file_uploads.link_id) AND (ql.access_token = (select lovtest.request_token()))))) OR ((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_assignments qa WHERE (qa.id = file_uploads.assignment_id) AND (qa.access_token = (select lovtest.request_token())))))));
alter policy "Public can insert file_uploads" on lovtest.file_uploads with check ((((link_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_links ql WHERE (ql.id = file_uploads.link_id) AND (ql.access_token = (select lovtest.request_token()))))) OR ((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_assignments qa WHERE (qa.id = file_uploads.assignment_id) AND (qa.access_token = (select lovtest.request_token())))))));
alter policy "Public can view file_uploads" on lovtest.file_uploads using (((link_id IS NOT NULL AND EXISTS (SELECT 1 FROM questionnaire_links ql WHERE ql.id = file_uploads.link_id AND ql.access_token = (select lovtest.request_token()))) OR (assignment_id IS NOT NULL AND EXISTS (SELECT 1 FROM questionnaire_assignments qa WHERE qa.id = file_uploads.assignment_id AND qa.access_token = (select lovtest.request_token())))));
alter policy "Public can view org via domain token" on lovtest.organizations using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM domains d WHERE ((d.organization_id = organizations.id) AND (d.portal_access_token = (select lovtest.request_token())))))));
alter policy "Public can view profiles by invite token" on lovtest.profiles using (((invite_token = (select lovtest.request_token())) AND (invite_status = 'invited'::text)));
alter policy "Public can update profile by invite token" on lovtest.profiles using (((invite_token = (select lovtest.request_token())) AND (invite_status = 'invited'::text)));
alter policy "Public can view proposal_conditions" on lovtest.proposal_conditions using (((auth.uid() IS NULL) AND EXISTS (SELECT 1 FROM proposals p WHERE p.id = proposal_conditions.proposal_id AND p.access_token = (select lovtest.request_token()))));
alter policy "Public can view proposals by token" on lovtest.proposals using (((access_token = (select lovtest.request_token())) AND (auth.uid() IS NULL)));
alter policy "Public can view prospects by estimate token" on lovtest.prospects using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM (estimate_prospects ep JOIN estimates e ON ((e.id = ep.estimate_id))) WHERE ((ep.prospect_id = prospects.id) AND (e.access_token = (select lovtest.request_token())))))));
alter policy "Public can insert assignment_responses" on lovtest.questionnaire_assignment_responses with check (((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_assignments qa WHERE (qa.id = questionnaire_assignment_responses.assignment_id) AND (qa.access_token = (select lovtest.request_token()))))));
alter policy "Public can view assignment_responses" on lovtest.questionnaire_assignment_responses using (EXISTS (SELECT 1 FROM questionnaire_assignments qa WHERE qa.id = questionnaire_assignment_responses.assignment_id AND qa.access_token = (select lovtest.request_token())));
alter policy "Public can update assignment_responses" on lovtest.questionnaire_assignment_responses using (((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_assignments qa WHERE (qa.id = questionnaire_assignment_responses.assignment_id) AND (qa.access_token = (select lovtest.request_token())))))) with check (((assignment_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM questionnaire_assignments qa WHERE (qa.id = questionnaire_assignment_responses.assignment_id) AND (qa.access_token = (select lovtest.request_token()))))));
alter policy "Public can view assignments by token" on lovtest.questionnaire_assignments using ((access_token = (select lovtest.request_token())));
alter policy "Public can update assignments" on lovtest.questionnaire_assignments using (((access_token = (select lovtest.request_token())))) with check (((access_token = (select lovtest.request_token()))));
alter policy "Public can view seo_locations for reports with token" on lovtest.seo_locations using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM (seo_report_rankings srr JOIN seo_reports sr ON ((sr.id = srr.report_id))) WHERE ((srr.location_id = seo_locations.id) AND (sr.access_token = (select lovtest.request_token())))))));
alter policy "Public can view published report items by token" on lovtest.seo_report_items using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM (seo_report_sections sec JOIN seo_reports sr ON ((sr.id = sec.report_id))) WHERE ((sec.id = seo_report_items.section_id) AND (sr.access_token = (select lovtest.request_token())))))));
alter policy "Public can view published report rankings by token" on lovtest.seo_report_rankings using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM seo_reports sr WHERE ((sr.id = seo_report_rankings.report_id) AND (sr.access_token = (select lovtest.request_token())))))));
alter policy "Public can view published report sections by token" on lovtest.seo_report_sections using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM seo_reports sr WHERE ((sr.id = seo_report_sections.report_id) AND (sr.access_token = (select lovtest.request_token())))))));
alter policy "Anyone can insert seo_report_views" on lovtest.seo_report_views with check (((report_id IS NOT NULL) AND (EXISTS ( SELECT 1 FROM seo_reports sr WHERE ((sr.id = seo_report_views.report_id) AND (sr.access_token = (select lovtest.request_token())))))));
alter policy "Public can view reports by token" on lovtest.seo_reports using (((access_token = (select lovtest.request_token())) AND (auth.uid() IS NULL)));
alter policy "Public can view services via domain token" on lovtest.services using (((auth.uid() IS NULL) AND (EXISTS ( SELECT 1 FROM (domain_services ds JOIN domains d ON ((d.id = ds.domain_id))) WHERE ((ds.service_id = services.id) AND (d.portal_access_token = (select lovtest.request_token())))))));

-- Restore, with the token, what step 1 closed. Stored logins stay closed to token links for good:
-- clients see them after signing in ("Customers can view org domain logins").
drop policy if exists "Portal guest read form_endpoints via domain token" on lovtest.form_endpoints;
create policy "Portal guest read form_endpoints via domain token" on lovtest.form_endpoints for select to anon
  using (domain_id in (select d.id from lovtest.domains d where d.portal_access_token = (select lovtest.request_token())));
drop policy if exists "Portal guest read form_submissions via domain token" on lovtest.form_submissions;
create policy "Portal guest read form_submissions via domain token" on lovtest.form_submissions for select to anon
  using (form_id in (select fe.id from lovtest.form_endpoints fe join lovtest.domains d on d.id = fe.domain_id
                     where d.portal_access_token = (select lovtest.request_token())));
drop policy if exists "Public can view contacts for questionnaires" on lovtest.contacts;
create policy "Public can view contacts for questionnaires" on lovtest.contacts for select to anon
  using (exists (select 1 from lovtest.questionnaire_assignments qa
                 where qa.contact_id = contacts.id and qa.access_token = (select lovtest.request_token())));
drop policy if exists "Public can update dns wizard by token" on lovtest.dns_wizard_submissions;
create policy "Public can update dns wizard by token" on lovtest.dns_wizard_submissions for update to anon
  using (access_token = (select lovtest.request_token())) with check (access_token = (select lovtest.request_token()));

-- no token: nothing
set local role anon;
do $$ begin
  assert (select count(*) from lovtest.domains) = 0, 'FAIL 2a: domains without token';
  assert (select count(*) from lovtest.organizations) = 0, 'FAIL 2b';
  assert (select count(*) from lovtest.estimates) = 0, 'FAIL 2c';
  assert (select count(*) from lovtest.seo_reports) = 0, 'FAIL 2d';
  assert (select count(*) from lovtest.questionnaire_assignments) = 0, 'FAIL 2e';
  assert (select count(*) from lovtest.profiles) = 0, 'FAIL 2f';
  assert (select count(*) from lovtest.dns_wizard_submissions) = 0, 'FAIL 2g';
  assert (select count(*) from lovtest.form_submissions) = 0, 'FAIL 2h';
end $$;
update lovtest.estimates set status = 'approved';
reset role;
do $$ begin assert (select count(*) from lovtest.estimates where status = 'approved') = 0, 'FAIL 2i: estimate approved without token'; end $$;
-- client A's domain link: only A, and never logins
set local role anon;
select set_config('request.headers', '{"x-access-token":"tokA-domain-xxxxxxxxxxxxxxxx"}', true);
do $$ begin
  assert (select count(*) from lovtest.domains) = 1 and (select domain_name from lovtest.domains) = 'a.test', 'FAIL 2j: domain link';
  assert (select count(*) from lovtest.organizations) = 1, 'FAIL 2k: org via link';
  assert (select count(*) from lovtest.form_submissions) = 1, 'FAIL 2l: own leads via link';
  assert (select count(*) from lovtest.logins) = 0, 'FAIL 2m: logins must stay closed';
  assert (select count(*) from lovtest.estimates) = 0, 'FAIL 2n: domain token must not open estimates';
end $$;
-- A's questionnaire link: A's assignment and contact only
select set_config('request.headers', '{"x-access-token":"tokA-quest-xxxxxxxxxxxxxxxxx"}', true);
do $$ begin
  assert (select count(*) from lovtest.questionnaire_assignments) = 1, 'FAIL 2o';
  assert (select count(*) from lovtest.contacts) = 1 and (select email from lovtest.contacts) = 'a@x.test', 'FAIL 2p';
end $$;
-- A's estimate link: can approve A only
select set_config('request.headers', '{"x-access-token":"tokA-est-xxxxxxxxxxxxxxxxxxx"}', true);
update lovtest.estimates set status = 'approved';
select set_config('request.headers', '{"x-access-token":"tokA-seo-xxxxxxxxxxxxxxxxxxx"}', true);
do $$ begin
  assert (select count(*) from lovtest.seo_reports) = 1, 'FAIL 2q: report link';
  assert (select count(*) from lovtest.domains) = 1, 'FAIL 2r: report link shows its domain';
end $$;
select set_config('request.headers', '{"x-access-token":"tokB-inv-xxxxxxxxxxxxxxxxxxx"}', true);
do $$ begin assert (select count(*) from lovtest.profiles) = 1, 'FAIL 2s: invite link'; end $$;
reset role;
do $$ begin assert (select count(*) from lovtest.estimates where status = 'approved') = 1, 'FAIL 2t: exactly A approved'; end $$;
select 'ALL LOVABLE FIX TESTS PASSED' as result;
rollback;
