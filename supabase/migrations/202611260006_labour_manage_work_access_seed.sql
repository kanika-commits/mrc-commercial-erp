-- Optional source-backed metadata only for the Manage Work route.
-- This does not enable any organization entitlement. It grants the existing
-- global super_admin role the route actions already defined by the clone's
-- permission matrix; module assignment remains organization-specific.
begin;

insert into public.erp_modules (module_group, module_code, module_name, route, sort_order, status)
select v.module_group, v.module_code, v.module_name, v.route, v.sort_order, 'active'
from (values
  ('labour_management', 'labour_workers', 'Labourers', '/labour/workers', 1),
  ('labour_management', 'labour_contractors', 'Labour Contractors', '/labour/contractors', 2),
  ('labour_management', 'labour_deployments', 'Labour Deployments', '/labour/workers', 4)
) as v(module_group, module_code, module_name, route, sort_order)
where not exists (
  select 1 from public.erp_modules m where m.module_code = v.module_code
);

insert into public.role_permissions (role_id, module_code, action_code, allowed)
select r.id, p.module_code, p.action_code, true
from public.roles r
cross join (values
  ('labour_workers', 'view'),
  ('labour_workers', 'add'),
  ('labour_workers', 'edit'),
  ('labour_workers', 'delete'),
  ('labour_workers', 'upload'),
  ('labour_workers', 'import'),
  ('labour_workers', 'export'),
  ('labour_workers', 'change_deployment'),
  ('labour_workers', 'change_rate'),
  ('labour_contractors', 'view'),
  ('labour_contractors', 'add'),
  ('labour_contractors', 'edit'),
  ('labour_deployments', 'view'),
  ('labour_deployments', 'add'),
  ('labour_deployments', 'edit'),
  ('labour_deployments', 'export')
) as p(module_code, action_code)
where r.role_code = 'super_admin'
  and not exists (
    select 1 from public.role_permissions existing
    where existing.role_id = r.id
      and existing.module_code = p.module_code
      and existing.action_code = p.action_code
  );

commit;
