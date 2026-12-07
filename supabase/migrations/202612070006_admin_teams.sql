-- Teams (Admin → Teams). A team has leads and members; a lead sees and manages their members' work.
-- Replaces profiles.manager_id as the meaning of "my team" (app.is_my_team), so every policy that uses it
-- (tasks, day logs, late work) follows. A person can be in several teams.

select app.register_module('admin', 'Admin', 'platform',
  array['view', 'view_users', 'manage_users', 'manage_teams', 'manage_roles', 'manage_modules', 'manage_markets',
        'view_audit', 'manage_settings'],
  1000, 'Users, teams, roles, modules, markets, settings and audit log');

create table public.teams (
  id          uuid primary key default gen_random_uuid(),
  brand_id    text not null default 'webstix' references public.brands (id),
  name        text not null check (length(trim(name)) > 0),
  description text,
  is_active   boolean not null default true,
  legacy_id   text,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (brand_id, name)
);
create trigger teams_touch before insert or update on public.teams
  for each row execute function app.touch();
select app.enable_audit('public.teams');

create table public.team_members (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  is_lead    boolean not null default false,
  brand_id   text not null references public.brands (id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (team_id, profile_id)
);
create index team_members_profile_idx on public.team_members (profile_id);
select app.enable_audit('public.team_members');

-- Brand comes from the team; members are staff of that brand.
create or replace function app.team_member_check() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_brand text;
begin
  select t.brand_id into v_brand from public.teams t where t.id = new.team_id;
  new.brand_id := v_brand;
  if not exists (select 1 from public.profiles p
                 where p.id = new.profile_id and p.kind = 'staff' and p.brand_id = v_brand) then
    raise exception 'Team members must be staff of the team''s company' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger team_members_check before insert or update on public.team_members
  for each row execute function app.team_member_check();

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
create policy teams_read on public.teams for select to authenticated
  using (app.is_staff() and app.can_see_brand(brand_id));
create policy team_members_read on public.team_members for select to authenticated
  using (app.is_staff() and app.can_see_brand(brand_id));
select app.policy_write('teams', $p$app.has_perm('admin', 'manage_teams', brand_id)$p$);
select app.policy_write('team_members', $p$app.has_perm('admin', 'manage_teams', brand_id)$p$);
grant select, insert, update, delete on public.teams, public.team_members to authenticated;

-- -----------------------------------------------------------------------------
-- "My team" = people in an active team I lead (plus myself).
-- -----------------------------------------------------------------------------
create or replace function app.my_team_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct m.profile_id
  from public.team_members l
  join public.teams t on t.id = l.team_id and t.is_active
  join public.team_members m on m.team_id = l.team_id
  where l.profile_id = auth.uid() and l.is_lead and m.profile_id <> auth.uid()
    and exists (select 1 from public.profiles me where me.id = auth.uid() and me.status = 'active')
$$;

create or replace function app.is_my_team(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_profile = auth.uid() or p_profile in (select app.my_team_ids())
$$;

create or replace function public.my_team() returns setof uuid
language sql stable security invoker set search_path = '' as $$ select app.my_team_ids() $$;
revoke execute on function public.my_team() from public, anon;
grant execute on function public.my_team() to authenticated;
revoke execute on function app.team_member_check() from public, anon, authenticated;

-- Existing manager links become teams ("<Manager>'s team", manager as lead).
insert into public.teams (brand_id, name)
select distinct m.brand_id, coalesce(nullif(m.display_name, ''), nullif(m.full_name, ''), 'Manager') || '''s team'
from public.profiles p join public.profiles m on m.id = p.manager_id
on conflict (brand_id, name) do nothing;
insert into public.team_members (team_id, profile_id, is_lead)
select t.id, m.id, true
from public.profiles m
join public.teams t on t.brand_id = m.brand_id
  and t.name = coalesce(nullif(m.display_name, ''), nullif(m.full_name, ''), 'Manager') || '''s team'
where exists (select 1 from public.profiles p where p.manager_id = m.id) and m.kind = 'staff'
on conflict do nothing;
insert into public.team_members (team_id, profile_id)
select t.id, p.id
from public.profiles p
join public.profiles m on m.id = p.manager_id
join public.teams t on t.brand_id = m.brand_id
  and t.name = coalesce(nullif(m.display_name, ''), nullif(m.full_name, ''), 'Manager') || '''s team'
where p.kind = 'staff' and p.brand_id = m.brand_id
on conflict do nothing;
comment on column public.profiles.manager_id is 'Deprecated (2026-12-07): teams decide "my team". Not read by the app.';
