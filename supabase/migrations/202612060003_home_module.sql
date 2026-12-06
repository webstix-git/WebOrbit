-- Module: home (launcher + My profile). Manifest: src/modules/home/module.ts
select app.register_module('home', 'Home', 'platform', array['view'], 0, 'Launcher and my profile');

update public.module_brands set enabled = true where module_id = 'home';

-- Everyone signed in may open Home.
insert into public.role_permissions (role_id, module_id, action, scope)
select r.id, 'home', 'view', 'own' from public.roles r
on conflict do nothing;
