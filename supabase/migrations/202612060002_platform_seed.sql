-- =============================================================================
-- Platform reference data that every environment needs (dev and prod).
-- Sample/demo data lives in supabase/seed.sql instead.
-- =============================================================================

insert into public.brands (id, name, site_url, mail_domain) values
  ('webstix', 'WebStix',                'https://crm.webstix.com',   'mail.webstix.com'),
  ('midwest', 'Midwest Family Support', 'https://midwestportal.com', 'mail.midwestportal.com')
on conflict (id) do nothing;

-- System roles. is_system roles cannot be renamed or deleted; their permissions can be edited.
insert into public.roles (key, brand_id, area, name, description, is_system) values
  ('super_admin',     'webstix', 'admin',  'Super Admin',     'Everything, including users, roles, modules and settings', true),
  ('employee',        'webstix', 'admin',  'Employee',        'WebStix staff member', true),
  ('manager',         'webstix', 'admin',  'Manager',         'WebStix manager: sees their team', true),
  ('midwest_staff',   'midwest', 'admin',  'Midwest staff',   'Midwest staff member, limited to their markets', true),
  ('midwest_manager', 'midwest', 'admin',  'Midwest manager', 'Midwest cross-market manager', true),
  ('client_admin',    'webstix', 'portal', 'Client admin',    'Customer: manages their organization''s users', true),
  ('client_user',     'webstix', 'portal', 'Client user',     'Customer user', true),
  ('client_admin',    'midwest', 'portal', 'Client admin',    'Customer: manages their organization''s users', true),
  ('client_user',     'midwest', 'portal', 'Client user',     'Customer user', true)
on conflict (brand_id, key) do nothing;
