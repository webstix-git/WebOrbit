-- Module: projects (Projects: stages, deliverables, approvals). Manifest: src/modules/projects/module.ts
-- Scope: docs/product/projects-scope.md. Depends on: clients (organizations, contacts), tasks (time).
-- Who sees a project:
--   staff  : by permission scope. own = creator, member, or someone with a task on it; team = also projects
--            with a member of my team; market / all = every project the scope allows (has_perm checks markets).
--   clients: their organization's projects, never internal ones, only client-visible deliverables and comments.
-- Midwest staff only view (decision 2026-12-07). Settings (stages, statuses, templates): projects.manage_settings.
select app.register_module('projects', 'Projects', 'operational',
  array['view', 'create', 'edit', 'delete', 'manage_settings'], 20,
  'Client projects: stages, deliverables, approvals, hours vs estimate');
update public.module_brands set enabled = true where module_id = 'projects';

-- -----------------------------------------------------------------------------
-- Settings lists: statuses, stages (per brand)
-- -----------------------------------------------------------------------------
create table public.project_statuses (
  id         uuid primary key default gen_random_uuid(),
  brand_id   text not null references public.brands (id),
  name       text not null check (length(trim(name)) > 0),
  color      text not null default 'slate',
  sort_order int not null default 100,
  is_closed  boolean not null default false,
  is_default boolean not null default false,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (brand_id, name)
);
create unique index project_statuses_one_default on public.project_statuses (brand_id) where is_default;

create table public.project_stages (
  id             uuid primary key default gen_random_uuid(),
  brand_id       text not null references public.brands (id),
  name           text not null check (length(trim(name)) > 0),
  color          text not null default 'slate',
  sort_order     int not null default 100,
  client_visible boolean not null default true,
  on_timeline    boolean not null default true,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  created_by     uuid,
  updated_at     timestamptz not null default now(),
  updated_by     uuid,
  unique (brand_id, name)
);

-- -----------------------------------------------------------------------------
-- Templates
-- -----------------------------------------------------------------------------
create table public.project_templates (
  id          uuid primary key default gen_random_uuid(),
  brand_id    text not null references public.brands (id),
  name        text not null check (length(trim(name)) > 0),
  description text,
  type        text check (type in ('website_quick', 'website_regular', 'seo', 'internal')),
  is_default  boolean not null default false,
  is_active   boolean not null default true,
  legacy_id   text,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (brand_id, name)
);
create unique index project_templates_one_default on public.project_templates (brand_id, type) where is_default;

create table public.project_template_items (
  id               uuid primary key default gen_random_uuid(),
  brand_id         text not null references public.brands (id),
  template_id      uuid not null references public.project_templates (id) on delete cascade,
  stage_id         uuid references public.project_stages (id),
  name             text not null check (length(trim(name)) > 0),
  description      text,
  estimate_minutes int not null default 0 check (estimate_minutes >= 0),
  visibility       text not null default 'client' check (visibility in ('client', 'team')),
  needs_approval   boolean not null default false,
  sort_order       int not null default 100,
  created_at       timestamptz not null default now(),
  created_by       uuid,
  updated_at       timestamptz not null default now(),
  updated_by       uuid
);
create index project_template_items_template_idx on public.project_template_items (template_id, sort_order);
create index project_template_items_stage_idx on public.project_template_items (stage_id);

-- Template items copy the template's brand.
create or replace function app.project_template_item_brand() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.brand_id := (select t.brand_id from public.project_templates t where t.id = new.template_id);
  return new;
end $$;
create trigger project_template_items_brand before insert or update of template_id on public.project_template_items
  for each row execute function app.project_template_item_brand();

do $$
declare t text;
begin
  foreach t in array array['project_statuses', 'project_stages', 'project_templates', 'project_template_items'] loop
    execute format('create trigger %I before insert or update on public.%I for each row execute function app.touch()', t || '_touch', t);
    perform app.enable_audit(format('public.%I', t)::regclass);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (app.has_perm(''projects'', ''view'', brand_id))', t || '_read', t);
    perform app.policy_write(t, $p$app.is_staff() and app.has_perm('projects', 'manage_settings', brand_id)$p$);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Projects
-- -----------------------------------------------------------------------------
create sequence public.projects_code_seq;
grant usage on sequence public.projects_code_seq to authenticated;

create table public.projects (
  id                    uuid primary key default gen_random_uuid(),
  brand_id              text not null default 'webstix' references public.brands (id),
  market_id             uuid references public.markets (id),
  code                  text not null unique default ('PR-' || nextval('public.projects_code_seq')),
  name                  text not null check (length(trim(name)) > 0),
  description           text,
  type                  text not null check (type in ('website_quick', 'website_regular', 'seo', 'internal')),
  organization_id       uuid references public.organizations (id),
  status_id             uuid references public.project_statuses (id),
  template_id           uuid references public.project_templates (id) on delete set null,
  sales_rep_id          uuid references public.profiles (id),
  estimate_low_minutes  int check (estimate_low_minutes >= 0),
  estimate_high_minutes int check (estimate_high_minutes >= 0),
  start_on              date,
  target_on             date,
  next_step_text        text,
  next_step_owner_id    uuid references public.profiles (id),
  next_step_due_on      date,
  completed_at          timestamptz,
  deleted_at            timestamptz,
  legacy_id             text,
  created_at            timestamptz not null default now(),
  created_by            uuid,
  updated_at            timestamptz not null default now(),
  updated_by            uuid,
  constraint projects_org check ((type = 'internal') = (organization_id is null)),
  constraint projects_estimate check (estimate_low_minutes is null or estimate_high_minutes is null
                                      or estimate_high_minutes >= estimate_low_minutes),
  constraint projects_dates check (start_on is null or target_on is null or target_on >= start_on)
);
comment on table public.projects is 'Client projects. Work and time are Tasks & Time tasks linked by tasks.project_id / deliverable_id.';
create index projects_org_idx on public.projects (organization_id);
create index projects_market_idx on public.projects (market_id);
create index projects_status_idx on public.projects (status_id);
create index projects_template_idx on public.projects (template_id);
create index projects_sales_rep_idx on public.projects (sales_rep_id);
create index projects_next_owner_idx on public.projects (next_step_owner_id);
create index projects_created_by_idx on public.projects (created_by);

create table public.project_members (
  id                 uuid primary key default gen_random_uuid(),
  brand_id           text not null default 'webstix' references public.brands (id),
  project_id         uuid not null references public.projects (id) on delete cascade,
  profile_id         uuid references public.profiles (id),
  contact_id         uuid references public.contacts (id) on delete cascade,
  is_owner           boolean not null default false,
  notify_on_comments boolean not null default true,
  created_at         timestamptz not null default now(),
  created_by         uuid,
  updated_at         timestamptz not null default now(),
  updated_by         uuid,
  constraint project_members_who check ((profile_id is null) <> (contact_id is null)),
  constraint project_members_owner check (not is_owner or profile_id is not null),
  unique (project_id, profile_id),
  unique (project_id, contact_id)
);
create index project_members_profile_idx on public.project_members (profile_id);
create index project_members_contact_idx on public.project_members (contact_id);

create table public.deliverables (
  id               uuid primary key default gen_random_uuid(),
  brand_id         text not null default 'webstix' references public.brands (id),
  market_id        uuid references public.markets (id),
  project_id       uuid not null references public.projects (id) on delete cascade,
  stage_id         uuid references public.project_stages (id),
  name             text not null check (length(trim(name)) > 0),
  description      text,
  status           text not null default 'not_started'
                   check (status in ('not_started', 'in_progress', 'waiting', 'completed')),
  assignee_id      uuid references public.profiles (id),
  due_on           date,
  estimate_minutes int not null default 0 check (estimate_minutes >= 0),
  visibility       text not null default 'client' check (visibility in ('client', 'team')),
  needs_approval   boolean not null default false,
  approval         text not null default 'none' check (approval in ('none', 'requested', 'approved', 'changes_requested')),
  approval_note    text,
  approval_by      uuid references public.profiles (id),
  approval_at      timestamptz,
  sort_order       int not null default 100,
  completed_at     timestamptz,
  deleted_at       timestamptz,
  legacy_id        text,
  created_at       timestamptz not null default now(),
  created_by       uuid,
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  constraint deliverables_approval check (needs_approval or approval = 'none')
);
comment on column public.deliverables.status is 'not_started, in_progress, waiting (on the client or others), completed: the old app''s four.';
create index deliverables_project_idx on public.deliverables (project_id, sort_order);
create index deliverables_stage_idx on public.deliverables (stage_id);
create index deliverables_assignee_idx on public.deliverables (assignee_id);
create index deliverables_approval_by_idx on public.deliverables (approval_by);
create index deliverables_market_idx on public.deliverables (market_id);

create table public.deliverable_comments (
  id             uuid primary key default gen_random_uuid(),
  brand_id       text not null default 'webstix' references public.brands (id),
  deliverable_id uuid not null references public.deliverables (id) on delete cascade,
  author_id      uuid not null default auth.uid() references public.profiles (id),
  body           text not null check (length(trim(body)) > 0),
  visibility     text not null default 'client' check (visibility in ('client', 'team')),
  source         text not null default 'app' check (source in ('app', 'email')),
  legacy_author  text,
  created_at     timestamptz not null default now(),
  created_by     uuid,
  updated_at     timestamptz not null default now(),
  updated_by     uuid
);
create index deliverable_comments_deliverable_idx on public.deliverable_comments (deliverable_id, created_at);
create index deliverable_comments_author_idx on public.deliverable_comments (author_id);

create table public.project_activity (
  id             bigint generated always as identity primary key,
  brand_id       text not null default 'webstix' references public.brands (id),
  project_id     uuid not null references public.projects (id) on delete cascade,
  deliverable_id uuid references public.deliverables (id) on delete cascade,
  actor_id       uuid default auth.uid() references public.profiles (id),
  event          text not null,
  from_value     jsonb,
  to_value       jsonb,
  created_at     timestamptz not null default now()
);
create index project_activity_project_idx on public.project_activity (project_id, created_at);
create index project_activity_deliverable_idx on public.project_activity (deliverable_id);
create index project_activity_actor_idx on public.project_activity (actor_id);

-- -----------------------------------------------------------------------------
-- Tasks & Time link: a task belongs to a project (and optionally one of its deliverables)
-- -----------------------------------------------------------------------------
alter table public.tasks
  add column project_id     uuid references public.projects (id) on delete set null,
  add column deliverable_id uuid references public.deliverables (id) on delete set null;
create index tasks_projects_idx on public.tasks (project_id) where deleted_at is null;
create index tasks_deliverable_idx on public.tasks (deliverable_id);

-- -----------------------------------------------------------------------------
-- Visibility
-- -----------------------------------------------------------------------------
-- Uses the row's own columns (works for a row being inserted). Task involvement counts for "view" only.
create or replace function app.project_row_visible(
  p_id uuid, p_org uuid, p_type text, p_brand text, p_market uuid, p_creator uuid, p_action text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_perm('projects', p_action, p_brand, p_market) and (
    case when app.is_staff() then
         app.perm_scope('projects', p_action) in ('all', 'market')
      or p_creator = auth.uid()
      or exists (select 1 from public.project_members m where m.project_id = p_id and m.profile_id = auth.uid())
      or (p_action = 'view' and exists (
            select 1 from public.tasks t
            where t.project_id = p_id and t.deleted_at is null
              and (t.owner_id = auth.uid()
                   or exists (select 1 from public.task_assignees a where a.task_id = t.id and a.profile_id = auth.uid()))))
      or (app.perm_scope('projects', p_action) = 'team' and (
             app.is_my_team(p_creator)
          or exists (select 1 from public.project_members m
                     where m.project_id = p_id and m.profile_id is not null and app.is_my_team(m.profile_id))))
    else p_type <> 'internal' and p_org is not null and p_org = app.my_organization()
    end)
$$;

-- For child tables: the project exists, is not deleted, and the user may see it for this action.
create or replace function app.project_visible(p_project uuid, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects p
                 where p.id = p_project and p.deleted_at is null
                   and app.project_row_visible(p.id, p.organization_id, p.type, p.brand_id, p.market_id, p.created_by, p_action))
$$;

-- A deliverable the user may see (clients: client-visible ones only).
create or replace function app.deliverable_visible(p_deliverable uuid, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deliverables d
                 where d.id = p_deliverable and d.deleted_at is null
                   and (app.is_staff() or d.visibility = 'client')
                   and app.project_visible(d.project_id, p_action))
$$;

-- -----------------------------------------------------------------------------
-- Guards
-- -----------------------------------------------------------------------------
create or replace function app.projects_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_closed boolean;
begin
  if new.organization_id is not null then
    select o.brand_id, o.market_id into new.brand_id, new.market_id
    from public.organizations o where o.id = new.organization_id;
    if new.brand_id is null then
      raise exception 'client % not found', new.organization_id using errcode = 'foreign_key_violation';
    end if;
  else
    new.market_id := null;
  end if;

  if new.status_id is null then
    new.status_id := (select s.id from public.project_statuses s where s.brand_id = new.brand_id and s.is_default);
  elsif not exists (select 1 from public.project_statuses s where s.id = new.status_id and s.brand_id = new.brand_id) then
    raise exception 'the status belongs to another brand' using errcode = 'check_violation';
  end if;

  v_closed := coalesce((select s.is_closed from public.project_statuses s where s.id = new.status_id), false);
  if not v_closed then
    new.completed_at := null;
  elsif tg_op = 'INSERT' or new.status_id is distinct from old.status_id then
    new.completed_at := coalesce(new.completed_at, now());
  end if;
  return new;
end $$;
create trigger projects_guard before insert or update on public.projects
  for each row execute function app.projects_guard();
create trigger projects_touch before insert or update on public.projects
  for each row execute function app.touch();
create trigger projects_soft_delete before update on public.projects
  for each row execute function app.guard_soft_delete('projects');
select app.enable_audit('public.projects');

-- Members and deliverables copy the project's brand (and market); contacts must be the project's client's.
create or replace function app.project_child_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.projects;
begin
  select * into p from public.projects where id = new.project_id;
  new.brand_id := p.brand_id;
  if tg_table_name = 'project_members' then
    if new.profile_id is not null and not exists (
         select 1 from public.profiles pr where pr.id = new.profile_id and pr.kind = 'staff') then
      raise exception 'a staff member must be a staff profile' using errcode = 'check_violation';
    end if;
    if new.contact_id is not null and not exists (
         select 1 from public.contacts c where c.id = new.contact_id and c.organization_id = p.organization_id) then
      raise exception 'the contact does not belong to this client' using errcode = 'check_violation';
    end if;
  elsif tg_table_name = 'deliverables' then
    new.market_id := p.market_id;
    if new.stage_id is not null and not exists (
         select 1 from public.project_stages s where s.id = new.stage_id and s.brand_id = p.brand_id) then
      raise exception 'the stage belongs to another brand' using errcode = 'check_violation';
    end if;
    if new.status <> 'completed' then
      new.completed_at := null;
    elsif tg_op = 'INSERT' or old.status <> 'completed' then
      new.completed_at := now();
    end if;
    if not new.needs_approval then
      new.approval := 'none';
    end if;
    -- Approval is changed only through deliverable_request_approval / deliverable_decide (system jobs are trusted).
    if tg_op = 'UPDATE' and auth.uid() is not null
       and coalesce(current_setting('app.approval_call', true), '') <> 'on'
       and (new.approval is distinct from old.approval and new.approval <> 'none'
            or new.approval_by is distinct from old.approval_by
            or new.approval_at is distinct from old.approval_at) then
      raise exception 'use Request approval / Approve to change the approval' using errcode = 'insufficient_privilege';
    end if;
    if tg_op = 'INSERT' and auth.uid() is not null then
      new.approval := 'none';
      new.approval_by := null;
      new.approval_at := null;
    end if;
  end if;
  return new;
end $$;
create trigger project_members_guard before insert or update on public.project_members
  for each row execute function app.project_child_guard();
create trigger project_members_touch before insert or update on public.project_members
  for each row execute function app.touch();
select app.enable_audit('public.project_members');

create trigger deliverables_guard before insert or update on public.deliverables
  for each row execute function app.project_child_guard();
create trigger deliverables_touch before insert or update on public.deliverables
  for each row execute function app.touch();
select app.enable_audit('public.deliverables');

-- Comments copy the brand; clients can only write client-visible comments.
create or replace function app.deliverable_comment_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.brand_id := (select d.brand_id from public.deliverables d where d.id = new.deliverable_id);
  if not app.is_staff() and auth.uid() is not null then
    new.visibility := 'client';
  end if;
  return new;
end $$;
create trigger deliverable_comments_guard before insert or update on public.deliverable_comments
  for each row execute function app.deliverable_comment_guard();
create trigger deliverable_comments_touch before insert or update on public.deliverable_comments
  for each row execute function app.touch();
select app.enable_audit('public.deliverable_comments');

-- A client or project moving brand / market: its children follow.
create or replace function app.projects_sync_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'organizations' then
    update public.projects set brand_id = new.brand_id, market_id = new.market_id where organization_id = new.id;
  else
    update public.deliverables set brand_id = new.brand_id, market_id = new.market_id where project_id = new.id;
    update public.project_members set brand_id = new.brand_id where project_id = new.id;
  end if;
  return null;
end $$;
create trigger organizations_sync_projects after update of brand_id, market_id on public.organizations
  for each row when (old.brand_id is distinct from new.brand_id or old.market_id is distinct from new.market_id)
  execute function app.projects_sync_org();
create trigger projects_sync_children after update of brand_id, market_id on public.projects
  for each row when (old.brand_id is distinct from new.brand_id or old.market_id is distinct from new.market_id)
  execute function app.projects_sync_org();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.projects enable row level security;
create policy projects_read on public.projects for select to authenticated
  using ((deleted_at is null or (app.is_staff() and app.has_perm('projects', 'delete', brand_id, market_id)))
         and app.project_row_visible(id, organization_id, type, brand_id, market_id, created_by, 'view'));
create policy projects_insert on public.projects for insert to authenticated
  with check (app.is_staff() and app.has_perm('projects', 'create', brand_id, market_id));
create policy projects_update on public.projects for update to authenticated
  using (app.is_staff() and app.project_row_visible(id, organization_id, type, brand_id, market_id, created_by, 'edit'))
  with check (app.is_staff() and app.has_perm('projects', 'edit', brand_id, market_id));
create policy projects_delete on public.projects for delete to authenticated
  using (app.is_super_admin());
grant select, insert, update, delete on public.projects to authenticated;

alter table public.project_members enable row level security;
create policy project_members_read on public.project_members for select to authenticated
  using (app.project_visible(project_id, 'view'));
-- The creator adds the first members right after inserting the project (they can edit it as its creator).
select app.policy_write('project_members', $p$app.is_staff() and app.project_visible(project_id, 'edit')$p$);
grant select, insert, update, delete on public.project_members to authenticated;

alter table public.deliverables enable row level security;
create policy deliverables_read on public.deliverables for select to authenticated
  using ((deleted_at is null or app.is_staff())
         and (app.is_staff() or visibility = 'client')
         and app.project_visible(project_id, 'view'));
create policy deliverables_insert on public.deliverables for insert to authenticated
  with check (app.is_staff() and app.project_visible(project_id, 'edit'));
create policy deliverables_update on public.deliverables for update to authenticated
  using (app.is_staff() and (app.project_visible(project_id, 'edit') or assignee_id = (select auth.uid())))
  with check (app.is_staff() and (app.project_visible(project_id, 'edit') or assignee_id = (select auth.uid())));
create policy deliverables_delete on public.deliverables for delete to authenticated
  using (app.is_staff() and app.project_visible(project_id, 'edit')
         and not exists (select 1 from public.tasks t where t.deliverable_id = deliverables.id));
grant select, insert, update, delete on public.deliverables to authenticated;

alter table public.deliverable_comments enable row level security;
create policy deliverable_comments_read on public.deliverable_comments for select to authenticated
  using ((app.is_staff() or visibility = 'client') and app.deliverable_visible(deliverable_id, 'view'));
create policy deliverable_comments_insert on public.deliverable_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and app.deliverable_visible(deliverable_id, 'view'));
create policy deliverable_comments_update on public.deliverable_comments for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy deliverable_comments_delete on public.deliverable_comments for delete to authenticated
  using (author_id = (select auth.uid()) or app.is_super_admin());
grant select, insert, update, delete on public.deliverable_comments to authenticated;

alter table public.project_activity enable row level security;
create policy project_activity_read on public.project_activity for select to authenticated
  using (app.is_staff() and app.project_visible(project_id, 'view'));
grant select on public.project_activity to authenticated;

-- -----------------------------------------------------------------------------
-- Activity
-- -----------------------------------------------------------------------------
create or replace function app.project_activity_log() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'projects' then
    if tg_op = 'INSERT' then
      insert into public.project_activity (brand_id, project_id, event, to_value)
      values (new.brand_id, new.id, 'created', jsonb_build_object('name', new.name));
      return null;
    end if;
    if new.status_id is distinct from old.status_id then
      insert into public.project_activity (brand_id, project_id, event, from_value, to_value)
      values (new.brand_id, new.id, 'status',
              to_jsonb((select s.name from public.project_statuses s where s.id = old.status_id)),
              to_jsonb((select s.name from public.project_statuses s where s.id = new.status_id)));
    end if;
    if new.next_step_text is distinct from old.next_step_text or new.next_step_owner_id is distinct from old.next_step_owner_id
       or new.next_step_due_on is distinct from old.next_step_due_on then
      insert into public.project_activity (brand_id, project_id, event, to_value)
      values (new.brand_id, new.id, 'next_step', jsonb_build_object(
        'text', new.next_step_text, 'owner', new.next_step_owner_id, 'due', new.next_step_due_on));
    end if;
    if new.deleted_at is distinct from old.deleted_at then
      insert into public.project_activity (brand_id, project_id, event)
      values (new.brand_id, new.id, case when new.deleted_at is null then 'restored' else 'deleted' end);
    end if;
  elsif tg_table_name = 'deliverables' then
    if tg_op = 'INSERT' then
      insert into public.project_activity (brand_id, project_id, deliverable_id, event, to_value)
      values (new.brand_id, new.project_id, new.id, 'deliverable_added', jsonb_build_object('name', new.name));
      return null;
    end if;
    if new.status is distinct from old.status then
      insert into public.project_activity (brand_id, project_id, deliverable_id, event, from_value, to_value)
      values (new.brand_id, new.project_id, new.id, 'deliverable_status', to_jsonb(old.status), to_jsonb(new.status));
    end if;
    if new.approval is distinct from old.approval and new.approval <> 'none' then
      insert into public.project_activity (brand_id, project_id, deliverable_id, event, to_value)
      values (new.brand_id, new.project_id, new.id, 'approval_' || new.approval, to_jsonb(new.approval_note));
    end if;
    if new.assignee_id is distinct from old.assignee_id then
      insert into public.project_activity (brand_id, project_id, deliverable_id, event, from_value, to_value)
      values (new.brand_id, new.project_id, new.id, 'deliverable_assignee', to_jsonb(old.assignee_id), to_jsonb(new.assignee_id));
    end if;
  elsif tg_table_name = 'deliverable_comments' then
    insert into public.project_activity (brand_id, project_id, deliverable_id, event, to_value)
    select new.brand_id, d.project_id, d.id, 'comment_added', to_jsonb(new.visibility)
    from public.deliverables d where d.id = new.deliverable_id;
  end if;
  return null;
end $$;
revoke execute on function app.project_activity_log() from public, anon, authenticated;
create trigger projects_activity after insert or update on public.projects
  for each row execute function app.project_activity_log();
create trigger deliverables_activity after insert or update on public.deliverables
  for each row execute function app.project_activity_log();
create trigger deliverable_comments_activity after insert on public.deliverable_comments
  for each row execute function app.project_activity_log();

-- -----------------------------------------------------------------------------
-- Approvals (only deliverables marked needs_approval: First draft, Final revision, Launch)
-- -----------------------------------------------------------------------------
create or replace function public.deliverable_request_approval(p_deliverable uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.deliverables;
begin
  select * into d from public.deliverables where id = p_deliverable and deleted_at is null;
  if d.id is null or not app.is_staff() or not app.project_visible(d.project_id, 'edit') then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not d.needs_approval then
    raise exception 'this deliverable does not need approval' using errcode = 'check_violation';
  end if;
  perform set_config('app.approval_call', 'on', true);
  update public.deliverables
     set approval = 'requested', approval_note = null, approval_by = null, approval_at = null,
         status = case when status = 'completed' then 'waiting' else status end
   where id = d.id;
  perform set_config('app.approval_call', '', true);
end $$;

-- The client (or staff on the client's behalf, recorded as them) approves or asks for changes.
create or replace function public.deliverable_decide(p_deliverable uuid, p_decision text, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.deliverables;
begin
  select * into d from public.deliverables where id = p_deliverable and deleted_at is null;
  if d.id is null or not (
       (app.is_staff() and app.project_visible(d.project_id, 'edit'))
    or (not app.is_staff() and d.visibility = 'client' and app.project_visible(d.project_id, 'view'))) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_decision not in ('approved', 'changes_requested') then
    raise exception 'decision must be approved or changes_requested' using errcode = 'check_violation';
  end if;
  if d.approval <> 'requested' then
    raise exception 'approval has not been requested' using errcode = 'check_violation';
  end if;
  if p_decision = 'changes_requested' and coalesce(trim(p_note), '') = '' then
    raise exception 'say what should change' using errcode = 'check_violation';
  end if;
  perform set_config('app.approval_call', 'on', true);
  update public.deliverables
     set approval = p_decision, approval_note = nullif(trim(p_note), ''), approval_by = auth.uid(), approval_at = now(),
         status = case when p_decision = 'approved' then 'completed' else 'in_progress' end
   where id = d.id;
  perform set_config('app.approval_call', '', true);
end $$;
revoke execute on function public.deliverable_request_approval(uuid) from public, anon;
revoke execute on function public.deliverable_decide(uuid, text, text) from public, anon;
grant execute on function public.deliverable_request_approval(uuid) to authenticated;
grant execute on function public.deliverable_decide(uuid, text, text) to authenticated;

-- Copy a template's items into a project as deliverables (runs as the caller: RLS applies).
create or replace function public.project_apply_template(p_project uuid, p_template uuid) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  n int;
begin
  insert into public.deliverables (project_id, stage_id, name, description, estimate_minutes, visibility, needs_approval, sort_order)
  select p_project, i.stage_id, i.name, i.description, i.estimate_minutes, i.visibility, i.needs_approval, i.sort_order
  from public.project_template_items i
  where i.template_id = p_template
  order by i.sort_order;
  get diagnostics n = row_count;
  update public.projects set template_id = p_template where id = p_project and template_id is distinct from p_template;
  return n;
end $$;
revoke execute on function public.project_apply_template(uuid, uuid) from public, anon;
grant execute on function public.project_apply_template(uuid, uuid) to authenticated;

-- A task's project must be its client's (internal projects: internal tasks), and one the user can see.
create or replace function app.tasks_project_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.projects;
begin
  if new.deliverable_id is not null then
    new.project_id := (select d.project_id from public.deliverables d where d.id = new.deliverable_id);
  end if;
  if new.project_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.project_id is not distinct from old.project_id
     and new.deliverable_id is not distinct from old.deliverable_id
     and new.organization_id is not distinct from old.organization_id then
    return new;
  end if;
  select * into p from public.projects where id = new.project_id;
  if p.organization_id is not null and p.organization_id is distinct from new.organization_id then
    raise exception 'the project belongs to another client' using errcode = 'check_violation';
  end if;
  if p.organization_id is null and new.kind <> 'internal' then
    raise exception 'an internal project takes internal tasks only' using errcode = 'check_violation';
  end if;
  if auth.uid() is not null and not app.project_visible(new.project_id, 'view') then
    raise exception 'you cannot see this project' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger tasks_project_guard before insert or update on public.tasks
  for each row execute function app.tasks_project_guard();

-- -----------------------------------------------------------------------------
-- Hours and progress (staff only; totals include everyone's time on the project)
-- -----------------------------------------------------------------------------
create or replace function public.project_summary(p_ids uuid[] default null)
returns table (
  project_id uuid, logged_minutes bigint, estimate_minutes bigint, deliverables_total int,
  deliverables_done int, stage_id uuid, last_activity_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with vis as (
    select p.id from public.projects p
    where app.is_staff() and p.deleted_at is null and (p_ids is null or p.id = any (p_ids))
      and app.project_row_visible(p.id, p.organization_id, p.type, p.brand_id, p.market_id, p.created_by, 'view'))
  select v.id,
    coalesce((select sum(l.actual_minutes) from public.tasks t join public.task_day_logs l on l.task_id = t.id
              where t.project_id = v.id and t.deleted_at is null), 0)::bigint,
    coalesce((select sum(d.estimate_minutes) from public.deliverables d where d.project_id = v.id and d.deleted_at is null), 0)::bigint,
    (select count(*) from public.deliverables d where d.project_id = v.id and d.deleted_at is null)::int,
    (select count(*) from public.deliverables d where d.project_id = v.id and d.deleted_at is null and d.status = 'completed')::int,
    (select d.stage_id from public.deliverables d left join public.project_stages s on s.id = d.stage_id
     where d.project_id = v.id and d.deleted_at is null and d.status <> 'completed'
     order by s.sort_order nulls last, d.sort_order limit 1),
    (select max(a.created_at) from public.project_activity a where a.project_id = v.id)
  from vis v
$$;
revoke execute on function public.project_summary(uuid[]) from public, anon;
grant execute on function public.project_summary(uuid[]) to authenticated;

create or replace function public.deliverable_hours(p_project uuid)
returns table (deliverable_id uuid, logged_minutes bigint, task_count int)
language sql stable security definer set search_path = '' as $$
  select t.deliverable_id, coalesce(sum(l.actual_minutes), 0)::bigint, count(distinct t.id)::int
  from public.tasks t left join public.task_day_logs l on l.task_id = t.id
  where app.is_staff() and app.project_visible(p_project, 'view')
    and t.project_id = p_project and t.deleted_at is null
  group by t.deliverable_id
$$;
revoke execute on function public.deliverable_hours(uuid) from public, anon;
grant execute on function public.deliverable_hours(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Seeds (both brands): statuses, stages; WebStix default templates
-- -----------------------------------------------------------------------------
insert into public.project_statuses (brand_id, name, color, sort_order, is_closed, is_default)
select b.id, s.name, s.color, s.sort, s.closed, s.def
from public.brands b
cross join (values ('Yet to start', 'slate', 10, false, true), ('In progress', 'blue', 20, false, false),
                   ('Waiting for response', 'amber', 30, false, false), ('On hold', 'orange', 40, false, false),
                   ('Completed', 'green', 50, true, false)) s(name, color, sort, closed, def)
on conflict (brand_id, name) do nothing;

insert into public.project_stages (brand_id, name, color, sort_order, client_visible, on_timeline)
select b.id, s.name, s.color, s.sort, s.cv, s.tl
from public.brands b
cross join (values ('Information gathering', 'slate', 10, true, true), ('Design', 'violet', 20, true, true),
                   ('Website first draft', 'blue', 30, true, true), ('Feedback and updates', 'amber', 40, true, true),
                   ('Final revision', 'orange', 50, true, true), ('Development', 'cyan', 60, false, true),
                   ('SEO', 'green', 70, true, true), ('Launch', 'emerald', 80, true, true),
                   ('Communication', 'slate', 90, true, false)) s(name, color, sort, cv, tl)
on conflict (brand_id, name) do nothing;

insert into public.project_templates (brand_id, name, description, type, is_default) values
  ('webstix', 'Website (Next.js)', 'Quick website: from information to launch', 'website_quick', true),
  ('webstix', 'Website (Regular)', 'Regular website with design and development', 'website_regular', true),
  ('webstix', 'SEO', 'SEO set-up', 'seo', true)
on conflict (brand_id, name) do nothing;

insert into public.project_template_items (template_id, stage_id, name, estimate_minutes, visibility, needs_approval, sort_order)
select t.id, s.id, i.name, i.est, i.vis, i.appr, i.sort
from (values
  ('Website (Next.js)', 'Information gathering', 'Collect content, logo and access', 60, 'client', false, 10),
  ('Website (Next.js)', 'Website first draft', 'First draft', 480, 'client', true, 20),
  ('Website (Next.js)', 'Feedback and updates', 'Client feedback and updates', 240, 'client', false, 30),
  ('Website (Next.js)', 'Final revision', 'Final revision', 120, 'client', true, 40),
  ('Website (Next.js)', 'SEO', 'On-page SEO basics', 120, 'client', false, 50),
  ('Website (Next.js)', 'Launch', 'Launch', 60, 'client', true, 60),
  ('Website (Regular)', 'Information gathering', 'Collect content, logo and access', 120, 'client', false, 10),
  ('Website (Regular)', 'Design', 'Home page design', 480, 'client', false, 20),
  ('Website (Regular)', 'Website first draft', 'First draft', 960, 'client', true, 30),
  ('Website (Regular)', 'Feedback and updates', 'Client feedback and updates', 480, 'client', false, 40),
  ('Website (Regular)', 'Final revision', 'Final revision', 240, 'client', true, 50),
  ('Website (Regular)', 'Development', 'Development and testing', 600, 'team', false, 60),
  ('Website (Regular)', 'SEO', 'On-page SEO basics', 180, 'client', false, 70),
  ('Website (Regular)', 'Launch', 'Launch', 120, 'client', true, 80),
  ('SEO', 'Information gathering', 'Keywords and access', 120, 'client', false, 10),
  ('SEO', 'SEO', 'On-page optimisation', 480, 'client', false, 20),
  ('SEO', 'SEO', 'Search Console and Analytics set-up', 120, 'team', false, 30),
  ('SEO', 'Launch', 'First report', 60, 'client', true, 40)
) i(tpl, stage, name, est, vis, appr, sort)
join public.project_templates t on t.brand_id = 'webstix' and t.name = i.tpl
join public.project_stages s on s.brand_id = 'webstix' and s.name = i.stage;

-- -----------------------------------------------------------------------------
-- Role grants. Midwest staff only view (2026-12-07). Settings: Super Admin.
-- -----------------------------------------------------------------------------
insert into public.role_permissions (role_id, module_id, action, scope)
select r.id, 'projects', a.action, a.scope
from public.roles r
join (values
  ('employee',        'view', 'own'),     ('employee', 'create', 'all'), ('employee', 'edit', 'own'),
  ('manager',         'view', 'team'),    ('manager',  'create', 'all'), ('manager',  'edit', 'team'),
  ('manager',         'delete', 'team'),
  ('midwest_staff',   'view', 'market'),
  ('midwest_manager', 'view', 'all')
) as a(role_key, action, scope) on a.role_key = r.key
on conflict do nothing;
