-- "Set password" (Admin → Users → user): a Super Admin sets a new password for another account.
-- One row per change, written by the set-user-password Edge Function (service role). The password is never stored.
-- Audited, so it also shows in Audit log.
create table public.password_reset_log (
  id         uuid primary key default gen_random_uuid(),
  brand_id   text not null references public.brands (id),
  actor_id   uuid not null references public.profiles (id) on delete cascade,
  target_id  uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index password_reset_log_target_idx on public.password_reset_log (target_id, created_at desc);
select app.enable_audit('public.password_reset_log');
alter table public.password_reset_log enable row level security;
-- Readable by people who can read the audit log; written only by the Edge Function (no write policy).
create policy password_reset_log_read on public.password_reset_log for select to authenticated
  using (app.has_perm('admin', 'view_audit'));
grant select on public.password_reset_log to authenticated;
