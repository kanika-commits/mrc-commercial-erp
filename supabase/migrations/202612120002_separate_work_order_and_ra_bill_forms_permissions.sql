-- Separate form surfaces from the underlying Work Order/RA Bill resources.
insert into public.erp_modules (module_group, module_code, module_name, route, sort_order, status)
values
  ('purchase', 'work_order_forms', 'Work Order Forms', '/forms/work-orders', 30.6, 'active'),
  ('project_management', 'ra_bill_forms', 'RA Bill Forms', '/forms/pilot/ra-bills', 3.1, 'active')
on conflict (module_code) do update set
  module_name = excluded.module_name,
  route = excluded.route,
  status = excluded.status;

-- Preserve legacy effective access exactly. Both form surfaces were
-- historically authorized through work_orders, so copy only existing grants;
-- do not seed access for a named user or role. Existing organization,
-- company, and site scope checks continue to apply.
insert into public.role_permissions (role_id, module_code, action_code, allowed)
select role_id, target.module_code, action_code, allowed
from public.role_permissions source
cross join (values ('work_order_forms'), ('ra_bill_forms')) as target(module_code)
where source.module_code = 'work_orders'
  and source.action_code in ('view', 'add', 'edit', 'delete', 'export')
  and not exists (
    select 1 from public.role_permissions existing
    where existing.role_id = source.role_id
      and existing.module_code = target.module_code
      and existing.action_code = source.action_code
  );

insert into public.user_permissions (user_id, module_code, action_code, allowed)
select user_id, target.module_code, action_code, allowed
from public.user_permissions source
cross join (values ('work_order_forms'), ('ra_bill_forms')) as target(module_code)
where source.module_code = 'work_orders'
  and source.action_code in ('view', 'add', 'edit', 'delete', 'export')
  and not exists (
    select 1 from public.user_permissions existing
    where existing.user_id = source.user_id
      and existing.module_code = target.module_code
      and existing.action_code = source.action_code
  );
