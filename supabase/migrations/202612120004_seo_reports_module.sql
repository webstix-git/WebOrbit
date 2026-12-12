-- Module: seo_reports ("SEO Reports": the monthly report of every SEO project in one place). Manifest: src/modules/seo_reports/module.ts
-- It owns no tables: it reads seo_orders / seo_order_reports / seo_report_views, so those tables' policies apply.
-- Additive: switched on for both brands, and given to every role that already has seo_projects.view.
select app.register_module('seo_reports', 'SEO Reports', 'operational', array['view'], 26,
  'Monthly reports for every SEO project: what is due, late and shared');
update public.module_brands set enabled = true where module_id = 'seo_reports';

insert into public.role_permissions (role_id, module_id, action, scope)
select role_id, 'seo_reports', 'view', scope
from public.role_permissions
where module_id = 'seo_projects' and action = 'view'
on conflict do nothing;
