-- Add independent permission-catalog entries for the two form workflows.
-- This is catalog metadata only: no organization assignments or permission
-- rows are created, and existing Work Order/RA Bill permissions are unchanged.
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
  ('purchase', 'work_order_forms', 'Work Order Forms', '/forms/work-orders', 30, 'active'),
  ('project_management', 'ra_bill_forms', 'RA Bill Form', '/forms/pilot/ra-bills', 3, 'active')
on conflict (module_code) do update
set module_group = excluded.module_group,
    module_name = excluded.module_name,
    route = excluded.route,
    sort_order = excluded.sort_order,
    status = 'active';

commit;
