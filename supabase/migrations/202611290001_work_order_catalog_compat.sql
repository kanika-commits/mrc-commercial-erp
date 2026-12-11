-- Clone-only catalog compatibility for the source-backed Work Order slice.
-- This migration adds metadata only. It does not create assignments, roles, or
-- permissions, and it does not change readiness.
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
  ('purchase', 'work_orders', 'Work Orders', '/work-orders', 1, 'active'),
  ('purchase', 'wo_approval', 'Work Order Approvals', '/approvals/work-orders', 2, 'active')
on conflict (module_code) do update
set module_group = excluded.module_group,
    module_name = excluded.module_name,
    route = excluded.route,
    sort_order = excluded.sort_order,
    status = 'active';

commit;
