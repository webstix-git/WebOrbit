-- Module: tasks (Tasks & Time, WebStix internal). Manifest: src/modules/tasks/module.ts
-- Scope: docs/product/tasks-scope.md. Depends on: clients, domains, services (links only).
-- Who sees a task: its creator, owner and assignees; managers also their team's (scope "team");
-- Super Admin everything. Billable is changed only by holders of tasks.set_billable (managers).
select app.register_module('tasks', 'Tasks & Time', 'internal',
  array['view', 'create', 'edit', 'delete', 'set_billable', 'manage_settings'], 15,
  'Tasks, day plans, timer, billable and overrun');
update public.module_brands set enabled = (brand_id = 'webstix') where module_id = 'tasks';

-- -----------------------------------------------------------------------------
-- Lists: task types, categories, internal projects
-- -----------------------------------------------------------------------------
create table public.task_types (
  id         uuid primary key default gen_random_uuid(),
  brand_id   text not null default 'webstix' references public.brands (id),
  name       text not null check (length(trim(name)) > 0),
  sort_order int not null default 100,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (brand_id, name)
);
create table public.task_categories (like public.task_types including all);
create table public.internal_projects (like public.task_types including all);
alter table public.internal_projects add column description text;
alter table public.task_categories add constraint task_categories_brand_fk foreign key (brand_id) references public.brands (id);
alter table public.internal_projects add constraint internal_projects_brand_fk foreign key (brand_id) references public.brands (id);

do $$
declare t text;
begin
  foreach t in array array['task_types', 'task_categories', 'internal_projects'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function app.touch()', t || '_touch', t);
    perform app.enable_audit(format('public.%I', t)::regclass);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (app.has_perm(''tasks'', ''view''))', t || '_read', t);
    perform app.policy_write(t, $p$app.has_perm('tasks', 'manage_settings', brand_id)$p$);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

insert into public.task_types (name, sort_order) values
  ('General', 10), ('Bug fix', 20), ('Design', 30), ('Meeting', 40), ('Research', 50), ('Email', 60),
  ('Review', 70), ('Other', 80);
insert into public.task_categories (name, sort_order) values
  ('Project', 10), ('Maintenance', 20), ('Display Ads', 30), ('SEO', 40), ('Pre-Sales', 50), ('HR', 60),
  ('Internal Projects', 70), ('AI Projects', 80), ('SEO Maintenance', 90), ('Website Care', 100), ('Training', 110),
  ('Project Management', 120), ('Admin', 130), ('Billing', 140), ('General Meeting', 150),
  ('Business Development', 160), ('Server', 170);
insert into public.internal_projects (name, sort_order) values
  ('HR', 10), ('Training', 20), ('Admin', 30), ('Internal Projects', 40), ('AI Projects', 50),
  ('Business Development', 60), ('Billing', 70), ('General Meeting', 80), ('Project Management', 90);

-- -----------------------------------------------------------------------------
-- Tasks
-- -----------------------------------------------------------------------------
create sequence public.tasks_code_seq;
grant usage on sequence public.tasks_code_seq to authenticated;

create table public.tasks (
  id                   uuid primary key default gen_random_uuid(),
  brand_id             text not null default 'webstix' references public.brands (id),
  market_id            uuid references public.markets (id),
  code                 text not null unique default ('WO-' || nextval('public.tasks_code_seq')),
  legacy_code          text,
  name                 text not null check (length(trim(name)) > 0),
  description          text,
  type_id              uuid references public.task_types (id),
  category_id          uuid references public.task_categories (id),
  kind                 text not null check (kind in ('client', 'internal')),
  organization_id      uuid references public.organizations (id),
  domain_id            uuid references public.domains (id) on delete set null,
  client_service_id    uuid references public.client_services (id) on delete set null,
  internal_project_id  uuid references public.internal_projects (id),
  owner_id             uuid not null default auth.uid() references public.profiles (id),
  status               text not null default 'not_started'
                       check (status in ('not_started', 'in_progress', 'on_hold', 'completed')),
  is_priority          boolean not null default false,
  scheduled_on         date,
  due_on               date,
  billable_minutes     int not null default 0 check (billable_minutes >= 0),
  billable_set_by      uuid references public.profiles (id),
  billable_set_at      timestamptz,
  recurrence           text not null default 'none' check (recurrence in ('none', 'daily', 'weekly', 'monthly')),
  recurrence_every     int not null default 1 check (recurrence_every between 1 and 365),
  recurrence_until     date,
  recurrence_next_on   date,
  recurrence_parent_id uuid references public.tasks (id) on delete set null,
  tags                 text[] not null default '{}',
  completed_at         timestamptz,
  deleted_at           timestamptz,
  created_at           timestamptz not null default now(),
  created_by           uuid,
  updated_at           timestamptz not null default now(),
  updated_by           uuid,
  constraint tasks_link check (
    (kind = 'client' and organization_id is not null and internal_project_id is null)
    or (kind = 'internal' and internal_project_id is not null and organization_id is null
        and domain_id is null and client_service_id is null)),
  constraint tasks_dates check (due_on is null or scheduled_on is null or due_on >= scheduled_on)
);
comment on table public.tasks is 'WebStix work items. Billable minutes are set by managers; time is in task_day_logs.';
create index tasks_owner_idx on public.tasks (owner_id);
create index tasks_created_by_idx on public.tasks (created_by);
create index tasks_org_idx on public.tasks (organization_id);
create index tasks_domain_idx on public.tasks (domain_id);
create index tasks_service_idx on public.tasks (client_service_id);
create index tasks_project_idx on public.tasks (internal_project_id);
create index tasks_type_idx on public.tasks (type_id);
create index tasks_category_idx on public.tasks (category_id);
create index tasks_market_idx on public.tasks (market_id);
create index tasks_parent_idx on public.tasks (recurrence_parent_id);
create index tasks_billable_by_idx on public.tasks (billable_set_by);
create index tasks_scheduled_idx on public.tasks (scheduled_on) where deleted_at is null;
create index tasks_recur_idx on public.tasks (recurrence_next_on) where recurrence <> 'none' and deleted_at is null;

create table public.task_assignees (
  task_id    uuid not null references public.tasks (id) on delete cascade,
  profile_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  primary key (task_id, profile_id)
);
create index task_assignees_profile_idx on public.task_assignees (profile_id);

-- Visibility. Uses the row's own columns (so it works for a row being inserted) plus assignees.
create or replace function app.task_row_visible(p_id uuid, p_owner uuid, p_creator uuid, p_brand text, p_action text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_perm('tasks', p_action, p_brand) and (
       app.perm_scope('tasks', p_action) = 'all'
    or p_owner = auth.uid() or p_creator = auth.uid()
    or exists (select 1 from public.task_assignees a where a.task_id = p_id and a.profile_id = auth.uid())
    or (app.perm_scope('tasks', p_action) = 'team' and (
          app.is_my_team(p_owner)
       or exists (select 1 from public.task_assignees a where a.task_id = p_id and app.is_my_team(a.profile_id)))))
$$;

-- For child tables: the task exists, is not deleted, and the user may see it for this action.
create or replace function app.task_visible(p_task uuid, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tasks t
                 where t.id = p_task and t.deleted_at is null
                   and app.task_row_visible(t.id, t.owner_id, t.created_by, t.brand_id, p_action))
$$;

-- Guard: links, market, billable, completion, recurrence. System jobs (no auth.uid()) are trusted.
create or replace function app.tasks_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_can_bill boolean := auth.uid() is null or app.has_perm('tasks', 'set_billable', new.brand_id);
begin
  if new.domain_id is not null and not exists (
       select 1 from public.domains d where d.id = new.domain_id and d.organization_id = new.organization_id) then
    raise exception 'the domain does not belong to this client' using errcode = 'check_violation';
  end if;
  if new.client_service_id is not null and not exists (
       select 1 from public.client_services s where s.id = new.client_service_id and s.organization_id = new.organization_id) then
    raise exception 'the service does not belong to this client' using errcode = 'check_violation';
  end if;
  new.market_id := (select o.market_id from public.organizations o where o.id = new.organization_id);

  if tg_op = 'INSERT' then
    if not v_can_bill then
      new.billable_minutes := 0;
    end if;
    if new.billable_minutes > 0 then
      new.billable_set_by := coalesce(auth.uid(), new.billable_set_by);
      new.billable_set_at := coalesce(new.billable_set_at, now());
    else
      new.billable_set_by := null;
      new.billable_set_at := null;
    end if;
  elsif new.billable_minutes is distinct from old.billable_minutes then
    if not v_can_bill then
      raise exception 'only a manager can change the billable hours' using errcode = 'insufficient_privilege';
    end if;
    new.billable_set_by := coalesce(auth.uid(), new.billable_set_by);
    new.billable_set_at := now();
  else
    new.billable_set_by := old.billable_set_by;
    new.billable_set_at := old.billable_set_at;
  end if;

  if new.status <> 'completed' then
    new.completed_at := null;
  elsif tg_op = 'INSERT' then
    new.completed_at := now();
  elsif old.status <> 'completed' then
    new.completed_at := now();
  end if;

  if new.recurrence = 'none' then
    new.recurrence_next_on := null;
  elsif tg_op = 'INSERT' then
    if new.recurrence_next_on is null then
      new.recurrence_next_on := app.task_next_occurrence(coalesce(new.scheduled_on, current_date), new.recurrence, new.recurrence_every);
    end if;
  elsif new.recurrence is distinct from old.recurrence or new.recurrence_every is distinct from old.recurrence_every
        or new.scheduled_on is distinct from old.scheduled_on or new.recurrence_next_on is null then
    new.recurrence_next_on := app.task_next_occurrence(coalesce(new.scheduled_on, current_date), new.recurrence, new.recurrence_every);
  end if;
  return new;
end $$;

create or replace function app.task_next_occurrence(p_from date, p_recurrence text, p_every int) returns date
language sql immutable set search_path = '' as $$
  select (p_from + case p_recurrence when 'daily' then make_interval(days => p_every)
                                      when 'weekly' then make_interval(weeks => p_every)
                                      when 'monthly' then make_interval(months => p_every) end)::date
$$;

create trigger tasks_guard before insert or update on public.tasks
  for each row execute function app.tasks_guard();
create trigger tasks_touch before insert or update on public.tasks
  for each row execute function app.touch();
create trigger tasks_soft_delete before update on public.tasks
  for each row execute function app.guard_soft_delete('tasks');
select app.enable_audit('public.tasks');
select app.enable_audit('public.task_assignees');

-- A client moving market: its tasks follow (for reports by market).
create or replace function app.tasks_sync_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.tasks set market_id = new.market_id where organization_id = new.id;
  return null;
end $$;
create trigger organizations_sync_tasks after update of market_id on public.organizations
  for each row when (old.market_id is distinct from new.market_id)
  execute function app.tasks_sync_org();

alter table public.tasks enable row level security;
create policy tasks_read on public.tasks for select to authenticated
  using ((deleted_at is null or app.has_perm('tasks', 'delete', brand_id))
         and app.task_row_visible(id, owner_id, created_by, brand_id, 'view'));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (app.is_staff() and app.has_perm('tasks', 'create', brand_id));
create policy tasks_update on public.tasks for update to authenticated
  using (app.is_staff() and app.task_row_visible(id, owner_id, created_by, brand_id, 'edit'))
  with check (app.is_staff() and app.has_perm('tasks', 'edit', brand_id));
create policy tasks_delete on public.tasks for delete to authenticated
  using (app.is_super_admin());
grant select, insert, update, delete on public.tasks to authenticated;

alter table public.task_assignees enable row level security;
create policy task_assignees_read on public.task_assignees for select to authenticated
  using (app.task_visible(task_id, 'view'));
select app.policy_write('task_assignees', $p$app.is_staff() and app.task_visible(task_id, 'edit')$p$);
grant select, insert, update, delete on public.task_assignees to authenticated;

-- -----------------------------------------------------------------------------
-- Day logs: one row per task, person and day (billing-terms.md)
-- -----------------------------------------------------------------------------
create table public.task_day_logs (
  id             uuid primary key default gen_random_uuid(),
  brand_id       text not null default 'webstix' references public.brands (id),
  task_id        uuid not null references public.tasks (id) on delete cascade,
  profile_id     uuid not null default auth.uid() references public.profiles (id),
  work_date      date not null,
  planned_minutes int not null default 0 check (planned_minutes between 0 and 1440),
  actual_minutes  int not null default 0 check (actual_minutes between 0 and 1440),
  note           text,
  created_at     timestamptz not null default now(),
  created_by     uuid,
  updated_at     timestamptz not null default now(),
  updated_by     uuid,
  unique (task_id, profile_id, work_date)
);
comment on column public.task_day_logs.work_date is 'The day in the person''s own timezone.';
create index task_day_logs_profile_idx on public.task_day_logs (profile_id, work_date);
create trigger task_day_logs_touch before insert or update on public.task_day_logs
  for each row execute function app.touch();
select app.enable_audit('public.task_day_logs');

-- My own rows on a task I can see; a manager may correct their team's (scope team/all).
create or replace function app.task_log_writable(p_task uuid, p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.task_visible(p_task, 'view') and (
       p_profile = auth.uid()
    or app.perm_scope('tasks', 'edit') = 'all'
    or (app.perm_scope('tasks', 'edit') = 'team' and app.is_my_team(p_profile)))
$$;

alter table public.task_day_logs enable row level security;
create policy task_day_logs_read on public.task_day_logs for select to authenticated
  using (app.task_visible(task_id, 'view'));
select app.policy_write('task_day_logs', $p$app.is_staff() and app.task_log_writable(task_id, profile_id)$p$);
grant select, insert, update, delete on public.task_day_logs to authenticated;

-- -----------------------------------------------------------------------------
-- Timer entries (written only by the timer functions below)
-- -----------------------------------------------------------------------------
create table public.task_time_entries (
  id           uuid primary key default gen_random_uuid(),
  brand_id     text not null default 'webstix' references public.brands (id),
  task_id      uuid not null references public.tasks (id) on delete cascade,
  profile_id   uuid not null references public.profiles (id),
  started_at   timestamptz not null default now(),
  ended_at     timestamptz,
  minutes      int check (minutes >= 0),
  work_date    date,
  source       text not null default 'timer' check (source in ('timer', 'manual')),
  auto_stopped boolean not null default false,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  constraint task_time_entries_order check (ended_at is null or ended_at >= started_at)
);
create unique index task_time_entries_one_running on public.task_time_entries (profile_id) where ended_at is null;
create index task_time_entries_task_idx on public.task_time_entries (task_id);
create trigger task_time_entries_touch before insert or update on public.task_time_entries
  for each row execute function app.touch();
select app.enable_audit('public.task_time_entries');

alter table public.task_time_entries enable row level security;
create policy task_time_entries_read on public.task_time_entries for select to authenticated
  using (profile_id = (select auth.uid()) or app.task_visible(task_id, 'view'));
grant select on public.task_time_entries to authenticated;

-- Close a running entry at p_end: minutes go to the day log of the start day in the person's timezone.
create or replace function app.timer_close(p_entry uuid, p_end timestamptz, p_auto boolean) returns int
language plpgsql security definer set search_path = '' as $$
declare
  e public.task_time_entries;
  v_tz text;
  v_min int;
  v_date date;
begin
  select * into e from public.task_time_entries where id = p_entry and ended_at is null for update;
  if e.id is null then return 0; end if;
  select coalesce(p.timezone, 'UTC') into v_tz from public.profiles p where p.id = e.profile_id;
  v_min := greatest(0, round(extract(epoch from (greatest(p_end, e.started_at) - e.started_at)) / 60))::int;
  v_date := (e.started_at at time zone v_tz)::date;
  update public.task_time_entries
     set ended_at = greatest(p_end, e.started_at), minutes = v_min, work_date = v_date, auto_stopped = p_auto
   where id = e.id;
  if v_min > 0 then
    perform set_config('tasks.log_source', case when p_auto then 'timer_auto' else 'timer' end, true);
    insert into public.task_day_logs (task_id, profile_id, work_date, actual_minutes)
    values (e.task_id, e.profile_id, v_date, least(v_min, 1440))
    on conflict (task_id, profile_id, work_date)
    do update set actual_minutes = least(public.task_day_logs.actual_minutes + excluded.actual_minutes, 1440);
    perform set_config('tasks.log_source', '', true);
  end if;
  return v_min;
end $$;
revoke execute on function app.timer_close(uuid, timestamptz, boolean) from public, anon, authenticated;

create or replace function app.timer_start(p_task uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_running uuid;
  v_id uuid;
begin
  if auth.uid() is null or not app.is_staff() or not app.task_visible(p_task, 'view') then
    raise exception 'you cannot log time on this task' using errcode = 'insufficient_privilege';
  end if;
  select id into v_running from public.task_time_entries where profile_id = auth.uid() and ended_at is null;
  if v_running is not null then perform app.timer_close(v_running, now(), false); end if;
  insert into public.task_time_entries (task_id, profile_id) values (p_task, auth.uid()) returning id into v_id;
  update public.tasks set status = 'in_progress' where id = p_task and status = 'not_started';
  return v_id;
end $$;

create or replace function app.timer_stop() returns int
language plpgsql security definer set search_path = '' as $$
declare v_running uuid;
begin
  select id into v_running from public.task_time_entries where profile_id = auth.uid() and ended_at is null;
  if v_running is null then return 0; end if;
  return app.timer_close(v_running, now(), false);
end $$;

-- Called by the app (PostgREST exposes public.*).
create or replace function public.tasks_timer_start(p_task uuid) returns uuid
language sql security invoker set search_path = '' as $$ select app.timer_start(p_task) $$;
create or replace function public.tasks_timer_stop() returns int
language sql security invoker set search_path = '' as $$ select app.timer_stop() $$;
revoke execute on function public.tasks_timer_start(uuid), public.tasks_timer_stop() from public, anon;
grant execute on function public.tasks_timer_start(uuid), public.tasks_timer_stop() to authenticated;

-- Stop timers left running: at the auto-stop hour (local time) if started before it, else after 12 hours.
create or replace function app.timer_auto_stop() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_hour int := coalesce((app.setting('tasks', 'timer_auto_stop_hour', 'webstix'))::int, 21);
  v_cut timestamptz;
  n int := 0;
begin
  for r in
    select e.id, e.started_at, coalesce(p.timezone, 'UTC') tz
    from public.task_time_entries e join public.profiles p on p.id = e.profile_id
    where e.ended_at is null
  loop
    v_cut := (((r.started_at at time zone r.tz)::date + make_time(v_hour, 0, 0)) at time zone r.tz);
    if v_cut <= r.started_at then v_cut := r.started_at + interval '12 hours'; end if;
    v_cut := least(v_cut, r.started_at + interval '12 hours');
    if now() >= v_cut then
      perform app.timer_close(r.id, v_cut, true);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function app.timer_auto_stop() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Comments and activity
-- -----------------------------------------------------------------------------
create table public.task_comments (
  id         uuid primary key default gen_random_uuid(),
  brand_id   text not null default 'webstix' references public.brands (id),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  author_id  uuid not null default auth.uid() references public.profiles (id),
  body       text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index task_comments_task_idx on public.task_comments (task_id);
create index task_comments_author_idx on public.task_comments (author_id);
create trigger task_comments_touch before insert or update on public.task_comments
  for each row execute function app.touch();
select app.enable_audit('public.task_comments');
alter table public.task_comments enable row level security;
create policy task_comments_read on public.task_comments for select to authenticated
  using (app.task_visible(task_id, 'view'));
create policy task_comments_insert on public.task_comments for insert to authenticated
  with check (app.is_staff() and author_id = (select auth.uid()) and app.task_visible(task_id, 'view'));
create policy task_comments_update on public.task_comments for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy task_comments_delete on public.task_comments for delete to authenticated
  using (author_id = (select auth.uid()) or app.is_super_admin());
grant select, insert, update, delete on public.task_comments to authenticated;

create table public.task_activity (
  id         bigint generated always as identity primary key,
  brand_id   text not null default 'webstix' references public.brands (id),
  task_id    uuid not null references public.tasks (id) on delete cascade,
  actor_id   uuid default auth.uid() references public.profiles (id),
  event      text not null,
  from_value jsonb,
  to_value   jsonb,
  created_at timestamptz not null default now()
);
create index task_activity_task_idx on public.task_activity (task_id, created_at);
create index task_activity_actor_idx on public.task_activity (actor_id);
alter table public.task_activity enable row level security;
create policy task_activity_read on public.task_activity for select to authenticated
  using (app.task_visible(task_id, 'view'));
grant select on public.task_activity to authenticated;

create or replace function app.task_activity_log() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  ev text;
  planned_changed boolean;
  actual_changed boolean;
  old_actual jsonb;
begin
  if tg_table_name = 'tasks' then
    if tg_op = 'INSERT' then
      insert into public.task_activity (task_id, event, to_value) values (new.id, 'created', jsonb_build_object('name', new.name));
      return null;
    end if;
    if new.status is distinct from old.status then
      ev := case when new.status = 'completed' then 'completed'
                 when old.status = 'completed' then 'reopened' else 'status_changed' end;
      insert into public.task_activity (task_id, event, from_value, to_value)
      values (new.id, ev, to_jsonb(old.status), to_jsonb(new.status));
    end if;
    if new.scheduled_on is distinct from old.scheduled_on or new.due_on is distinct from old.due_on then
      insert into public.task_activity (task_id, event, from_value, to_value) values (new.id, 'rescheduled',
        jsonb_build_object('scheduled_on', old.scheduled_on, 'due_on', old.due_on),
        jsonb_build_object('scheduled_on', new.scheduled_on, 'due_on', new.due_on));
    end if;
    if new.billable_minutes is distinct from old.billable_minutes then
      insert into public.task_activity (task_id, event, from_value, to_value)
      values (new.id, 'billable_changed', to_jsonb(old.billable_minutes), to_jsonb(new.billable_minutes));
    end if;
    if new.owner_id is distinct from old.owner_id then
      insert into public.task_activity (task_id, event, from_value, to_value)
      values (new.id, 'owner_changed', to_jsonb(old.owner_id), to_jsonb(new.owner_id));
    end if;
    if new.category_id is distinct from old.category_id then
      insert into public.task_activity (task_id, event, from_value, to_value)
      values (new.id, 'category_changed', to_jsonb(old.category_id), to_jsonb(new.category_id));
    end if;
    if new.deleted_at is distinct from old.deleted_at then
      insert into public.task_activity (task_id, event) values (new.id, case when new.deleted_at is null then 'restored' else 'deleted' end);
    end if;
  elsif tg_table_name = 'task_day_logs' then
    if tg_op = 'INSERT' then
      planned_changed := new.planned_minutes > 0;
      actual_changed := new.actual_minutes > 0;
      old_actual := null;
    else
      planned_changed := new.planned_minutes is distinct from old.planned_minutes;
      actual_changed := new.actual_minutes is distinct from old.actual_minutes;
      old_actual := to_jsonb(old.actual_minutes);
    end if;
    if planned_changed then
      insert into public.task_activity (task_id, event, to_value) values (new.task_id, 'day_planned',
        jsonb_build_object('date', new.work_date, 'profile_id', new.profile_id, 'minutes', new.planned_minutes));
    end if;
    if actual_changed then
      insert into public.task_activity (task_id, event, from_value, to_value) values (new.task_id, 'time_logged',
        old_actual,
        jsonb_build_object('date', new.work_date, 'profile_id', new.profile_id, 'minutes', new.actual_minutes,
                           'source', coalesce(nullif(current_setting('tasks.log_source', true), ''), 'manual')));
    end if;
  elsif tg_table_name = 'task_assignees' then
    if tg_op = 'INSERT' then
      insert into public.task_activity (task_id, event, to_value) values (new.task_id, 'assignee_added', to_jsonb(new.profile_id));
    elsif exists (select 1 from public.tasks t where t.id = old.task_id) then
      insert into public.task_activity (task_id, event, to_value) values (old.task_id, 'assignee_removed', to_jsonb(old.profile_id));
    end if;
  elsif tg_table_name = 'task_comments' then
    insert into public.task_activity (task_id, event) values (new.task_id, 'comment_added');
  end if;
  return null;
end $$;
revoke execute on function app.task_activity_log() from public, anon, authenticated;
create trigger tasks_activity after insert or update on public.tasks
  for each row execute function app.task_activity_log();
create trigger task_day_logs_activity after insert or update on public.task_day_logs
  for each row execute function app.task_activity_log();
create trigger task_assignees_activity after insert or delete on public.task_assignees
  for each row execute function app.task_activity_log();
create trigger task_comments_activity after insert on public.task_comments
  for each row execute function app.task_activity_log();

-- -----------------------------------------------------------------------------
-- Time summary (billing-terms.md): Billable / Internal billable inside the billable minutes, Overrun beyond.
-- -----------------------------------------------------------------------------
create view public.task_time_summary with (security_invoker = true) as
select t.id as task_id,
       t.kind,
       t.billable_minutes,
       coalesce(sum(l.planned_minutes), 0)::int as planned_minutes,
       coalesce(sum(l.actual_minutes), 0)::int as total_minutes,
       least(coalesce(sum(l.actual_minutes), 0), t.billable_minutes)::int as within_billable_minutes,
       greatest(coalesce(sum(l.actual_minutes), 0) - t.billable_minutes, 0)::int as overrun_minutes
from public.tasks t
left join public.task_day_logs l on l.task_id = t.id
group by t.id;
grant select on public.task_time_summary to authenticated;

-- -----------------------------------------------------------------------------
-- Late-working sessions (old late_working_*). Emails come with P3.
-- -----------------------------------------------------------------------------
create table public.late_work_sessions (
  id                uuid primary key default gen_random_uuid(),
  brand_id          text not null default 'webstix' references public.brands (id),
  profile_id        uuid not null default auth.uid() references public.profiles (id),
  work_date         date not null default current_date,
  estimated_minutes int not null check (estimated_minutes between 1 and 720),
  note              text,
  started_at        timestamptz not null default now(),
  ended_at          timestamptz,
  closing_note      text,
  status            text not null default 'active' check (status in ('active', 'completed')),
  created_at        timestamptz not null default now(),
  created_by        uuid,
  updated_at        timestamptz not null default now(),
  updated_by        uuid
);
create unique index late_work_sessions_one_active on public.late_work_sessions (profile_id) where status = 'active';
create index late_work_sessions_profile_idx on public.late_work_sessions (profile_id, work_date);
create trigger late_work_sessions_touch before insert or update on public.late_work_sessions
  for each row execute function app.touch();
select app.enable_audit('public.late_work_sessions');

create table public.late_work_items (
  id         uuid primary key default gen_random_uuid(),
  brand_id   text not null default 'webstix' references public.brands (id),
  session_id uuid not null references public.late_work_sessions (id) on delete cascade,
  task_id    uuid references public.tasks (id) on delete set null,
  title      text not null check (length(trim(title)) > 0),
  done       boolean not null default false,
  position   int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index late_work_items_session_idx on public.late_work_items (session_id);
create index late_work_items_task_idx on public.late_work_items (task_id);
create trigger late_work_items_touch before insert or update on public.late_work_items
  for each row execute function app.touch();
select app.enable_audit('public.late_work_items');

create or replace function app.late_work_visible(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_perm('tasks', 'view') and (
       p_profile = auth.uid()
    or app.perm_scope('tasks', 'view') = 'all'
    or (app.perm_scope('tasks', 'view') = 'team' and app.is_my_team(p_profile)))
$$;
create or replace function app.late_session_mine(p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.late_work_sessions s where s.id = p_session and s.profile_id = auth.uid())
$$;
create or replace function app.late_session_visible(p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.late_work_sessions s where s.id = p_session and app.late_work_visible(s.profile_id))
$$;

alter table public.late_work_sessions enable row level security;
create policy late_work_sessions_read on public.late_work_sessions for select to authenticated
  using (app.late_work_visible(profile_id));
select app.policy_write('late_work_sessions',
  $p$app.is_staff() and profile_id = (select auth.uid()) and app.has_perm('tasks', 'view')$p$);
grant select, insert, update, delete on public.late_work_sessions to authenticated;

alter table public.late_work_items enable row level security;
create policy late_work_items_read on public.late_work_items for select to authenticated
  using (app.late_session_visible(session_id));
select app.policy_write('late_work_items', $p$app.late_session_mine(session_id)$p$);
grant select, insert, update, delete on public.late_work_items to authenticated;

-- -----------------------------------------------------------------------------
-- Recurring tasks: a nightly job creates the next occurrence (a copy; the series keeps its root).
-- -----------------------------------------------------------------------------
create or replace function app.tasks_recur() returns int
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
  v_new uuid;
  n int := 0;
begin
  for t in
    select * from public.tasks
    where recurrence <> 'none' and deleted_at is null and recurrence_next_on <= current_date
      and (recurrence_until is null or recurrence_next_on <= recurrence_until)
    for update
  loop
    insert into public.tasks (brand_id, name, description, type_id, category_id, kind, organization_id, domain_id,
                              client_service_id, internal_project_id, owner_id, is_priority, scheduled_on, due_on,
                              billable_minutes, billable_set_by, billable_set_at, recurrence_parent_id, tags, created_by)
    values (t.brand_id, t.name, t.description, t.type_id, t.category_id, t.kind, t.organization_id, t.domain_id,
            t.client_service_id, t.internal_project_id, t.owner_id, t.is_priority, t.recurrence_next_on,
            case when t.due_on is not null and t.scheduled_on is not null
                 then t.recurrence_next_on + (t.due_on - t.scheduled_on) end,
            t.billable_minutes, t.billable_set_by, t.billable_set_at, t.id, t.tags, t.created_by)
    returning id into v_new;
    insert into public.task_assignees (task_id, profile_id, created_by)
    select v_new, a.profile_id, t.created_by from public.task_assignees a where a.task_id = t.id;
    update public.tasks
       set recurrence_next_on = app.task_next_occurrence(t.recurrence_next_on, t.recurrence, t.recurrence_every)
     where id = t.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function app.tasks_recur() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule('tasks-timer-auto-stop', '*/15 * * * *', $$select app.timer_auto_stop()$$);
select cron.schedule('tasks-recur', '30 0 * * *', $$select app.tasks_recur()$$);

-- Settings (manifest: src/modules/tasks/module.ts).
insert into public.module_settings (module_id, key, scope_type, value) values
  ('tasks', 'daily_capacity_minutes', 'default', '480'::jsonb),
  ('tasks', 'timer_auto_stop_hour', 'default', '21'::jsonb)
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Default access for system roles (edit in Admin -> Roles). Super Admin passes every check.
-- -----------------------------------------------------------------------------
insert into public.role_permissions (role_id, module_id, action, scope)
select r.id, 'tasks', a.action, a.scope
from public.roles r
join (values
  ('employee', 'view', 'own'), ('employee', 'create', 'all'), ('employee', 'edit', 'own'),
  ('manager',  'view', 'team'), ('manager', 'create', 'all'), ('manager', 'edit', 'team'),
  ('manager',  'delete', 'team'), ('manager', 'set_billable', 'all')
) as a(role_key, action, scope) on a.role_key = r.key and r.brand_id = 'webstix'
on conflict do nothing;
