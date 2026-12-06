-- Supabase performance advisor:
--  * split "for all" write policies into insert/update/delete so SELECT has one policy per table
--  * wrap auth.uid() in (select ...) so it is evaluated once per query, not per row
--  * index foreign keys
-- Pattern for new modules: one policy per operation (see docs/engineering/database.md).

create or replace function app.policy_write(p_table text, p_check text) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('drop policy if exists %I on public.%I', p_table || '_write', p_table);
  execute format('drop policy if exists %I on public.%I', p_table || '_insert', p_table);
  execute format('drop policy if exists %I on public.%I', p_table || '_update', p_table);
  execute format('drop policy if exists %I on public.%I', p_table || '_delete', p_table);
  execute format('create policy %I on public.%I for insert to authenticated with check (%s)', p_table || '_insert', p_table, p_check);
  execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', p_table || '_update', p_table, p_check, p_check);
  execute format('create policy %I on public.%I for delete to authenticated using (%s)', p_table || '_delete', p_table, p_check);
end $$;
revoke execute on function app.policy_write(text, text) from public, anon, authenticated;

select app.policy_write('markets', $p$app.has_perm('admin', 'manage_markets', brand_id)$p$);
select app.policy_write('profile_markets', $p$app.has_perm('admin', 'manage_users')$p$);
select app.policy_write('roles', $p$app.has_perm('admin', 'manage_roles', brand_id) and not is_system$p$);
select app.policy_write('user_roles', $p$app.has_perm('admin', 'manage_users') and (app.is_super_admin() or not app.is_super_admin_role(role_id))$p$);
select app.policy_write('role_permissions', $p$app.has_perm('admin', 'manage_roles')$p$);
select app.policy_write('module_settings', $p$app.has_perm(module_id, 'manage_settings', brand_id)$p$);

drop policy profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (app.is_staff() and app.can_see_brand(brand_id)));
drop policy profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()) or app.has_perm('admin', 'manage_users', brand_id))
  with check (id = (select auth.uid()) or app.has_perm('admin', 'manage_users', brand_id));
drop policy profile_markets_read on public.profile_markets;
create policy profile_markets_read on public.profile_markets for select to authenticated
  using (profile_id = (select auth.uid()) or app.has_perm('admin', 'view_users'));
drop policy user_roles_read on public.user_roles;
create policy user_roles_read on public.user_roles for select to authenticated
  using (profile_id = (select auth.uid()) or app.has_perm('admin', 'view_users'));

create index if not exists module_brands_brand_idx on public.module_brands (brand_id);
create index if not exists module_settings_brand_idx on public.module_settings (brand_id);
create index if not exists module_settings_market_idx on public.module_settings (market_id);
create index if not exists profile_markets_market_idx on public.profile_markets (market_id);
create index if not exists role_permissions_perm_idx on public.role_permissions (module_id, action);
