-- Module: admin (Super Admin area). Manifest: src/modules/admin/module.ts
select app.register_module('admin', 'Admin', 'platform',
  array['view', 'view_users', 'manage_users', 'manage_roles', 'manage_modules', 'manage_markets', 'view_audit', 'manage_settings'],
  1000, 'Users, roles, modules, markets, settings and audit log');

-- Admin lives on crm.webstix.com only.
update public.module_brands set enabled = (brand_id = 'webstix') where module_id = 'admin';

-- Platform-wide settings owned by the admin module.
insert into public.module_settings (module_id, key, scope_type, value) values
  ('admin', 'require_staff_mfa', 'default', 'false'::jsonb)
on conflict do nothing;

-- Managers can see the user directory.
insert into public.role_permissions (role_id, module_id, action, scope)
select r.id, 'admin', a, 'all'
from public.roles r, unnest(array['view', 'view_users']) a
where r.brand_id = 'webstix' and r.key = 'manager'
on conflict do nothing;
