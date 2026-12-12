-- =============================================================================
-- One-click sign-in from the old (Lovable) portal: every ticket used is recorded here once (jti is unique, so a
-- ticket can never be used twice), with what happened. Written only by the Edge Function sso-lovable (service
-- role); readable by people who can read the audit log, like view_as_log. Docs: docs/integrations/lovable-sso.md.
-- =============================================================================

create table public.sso_logins (
  id         uuid primary key default gen_random_uuid(),
  jti        text not null unique check (length(jti) between 8 and 100),
  source     text not null default 'lovable' check (source in ('lovable')),
  outcome    text not null check (outcome in ('signed_in', 'not_set_up', 'deactivated', 'mismatch')),
  profile_id uuid references public.profiles (id) on delete set null,
  brand_id   text references public.brands (id),
  created_at timestamptz not null default now(),
  created_by uuid
);
comment on table public.sso_logins is 'Tickets used to sign in from the old portal (one row per ticket; replay-proof).';
create index sso_logins_profile_idx on public.sso_logins (profile_id, created_at desc);
select app.enable_audit('public.sso_logins');
alter table public.sso_logins enable row level security;
create policy sso_logins_read on public.sso_logins for select to authenticated
  using (app.has_perm('admin', 'view_audit'));
grant select on public.sso_logins to authenticated;
