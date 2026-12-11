-- Forward-only delta after 202611290001 was applied.
-- Roles and Permissions are tenant-admin modules, not global Platform Owner
-- assignments. This migration changes catalog metadata only; it creates no
-- organization assignments or permission rows.
begin;

insert into public.erp_modules (
  module_group,
  module_code,
  module_name,
  route,
  sort_order,
  status
)
values
  ('administration', 'roles', 'Roles', '/admin/roles', 3, 'active'),
  ('administration', 'permissions', 'Permissions', '/admin/permissions', 4, 'active')
on conflict (module_code) do update
set module_group = excluded.module_group,
    module_name = excluded.module_name,
    route = excluded.route,
    sort_order = excluded.sort_order,
    status = 'active';

commit;
