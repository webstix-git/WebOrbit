-- "View as" (Admin → Users → View as): a Super Admin sees the app as one staff member.
-- One row per switch, written by the view-as Edge Function (service role). Audited, so it also shows in Audit log.
create table public.view_as_log (
  id         uuid primary key default gen_random_uuid(),
  brand_id   text not null references public.brands (id),
  actor_id   uuid not null references public.profiles (id) on delete cascade,
  target_id  uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid
);
create index view_as_log_actor_idx on public.view_as_log (actor_id, created_at desc);
select app.enable_audit('public.view_as_log');
alter table public.view_as_log enable row level security;
-- Readable by people who can read the audit log; written only by the Edge Function (no write policy).
create policy view_as_log_read on public.view_as_log for select to authenticated
  using (app.has_perm('admin', 'view_audit'));
grant select on public.view_as_log to authenticated;
