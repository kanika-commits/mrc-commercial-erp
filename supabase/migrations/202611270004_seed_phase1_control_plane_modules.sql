-- Forward-only Phase 1 catalog repair.
-- This changes only the three source-backed catalog rows. It does not create
-- organization entitlements or grant user permissions.

begin;

insert into public.erp_modules
  (module_group, module_code, module_name, route, sort_order, status)
values
  ('settings', 'companies', 'Companies', '/companies', 1, 'active'),
  ('settings', 'sites', 'Sites', '/sites', 2, 'active'),
  ('administration', 'users', 'Users', '/admin/users', 3, 'active')
on conflict (module_code) do update
set module_group = excluded.module_group,
    module_name = excluded.module_name,
    route = excluded.route,
    sort_order = excluded.sort_order,
    status = 'active';

commit;
