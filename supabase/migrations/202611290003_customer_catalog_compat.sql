-- Forward-only catalog metadata compatibility after the reviewed readiness
-- foundations. This does not make a blocked module ready and does not create
-- assignments, roles, permissions, entitlements, storage, or RPCs.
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
  ('reports', 'reports', 'Reports', '/reports', 1, 'active'),
  ('store_management', 'purchase_requisitions', 'Material Indent', '/purchase/requisitions', 0, 'active'),
  ('store_management', 'purchase_requisition_approval', 'Indent Approval', '/purchase/requisitions/approvals', 0.5, 'active'),
  ('purchase', 'procurement_purchase_queue', 'Purchase Queue', '/purchase/queue', 0.6, 'active'),
  ('purchase', 'procurement_purchase_orders', 'Purchase Orders', '/purchase/purchase-orders', 0.8, 'active'),
  ('project_management', 'ra_bills', 'RA Bills', '/ra-bills', 3, 'active'),
  ('settings', 'vendors', 'Vendors', '/vendors', 3, 'active'),
  ('settings', 'procurement_items', 'Item / Material Master', '/settings/items', 7.5, 'active'),
  ('settings', 'company_bank_accounts', 'Bank Accounts', '/company-bank-accounts', 4, 'active'),
  ('project_management', 'ra_approval', 'RA Bills & Debit Note Approvals', '/approvals', 4, 'active'),
  ('accounts', 'invoices', 'Invoices', '/invoices', 5, 'active'),
  ('accounts', 'itc_claims', 'ITC Review', '/invoices/itc', 6, 'active'),
  ('accounts', 'payments', 'Payments', '/payments', 7, 'active'),
  ('project_management', 'debit_notes', 'Debit Notes', '/debit-notes', 8, 'active'),
  ('project_management', 'credit_notes', 'Credit Notes', '/credit-notes', 8.5, 'active'),
  ('settings', 'labour_trades', 'Labour categories', '/labour/trades', 3, 'active'),
  ('hr', 'labour_workers', 'Labour Registration', '/labour/workers', 1, 'active'),
  ('hr', 'labour_daily_submission', 'Labour Approval', '/labour/approvals', 4.5, 'active'),
  ('settings', 'labour_muster_configuration', 'Labour Attendance Policy', '/labour/configuration', 9, 'active'),
  ('settings', 'labour_attendance_unlock', 'Attendance Date Access', '/settings/policies/attendance-date-access', 9.5, 'active'),
  ('settings', 'labour_attendance_policy', 'Labour Attendance Policy', '/labour/settings', 9, 'active'),
  ('purchase', 'procurement_purchase_order_approval', 'Purchase Order Approval', '/purchase/purchase-order-approvals', 9, 'active'),
  ('settings', 'purchase_requisition_approval_configuration', 'Indent Approval Policy', '/purchase/requisitions/configuration', 95, 'active'),
  ('store_management', 'procurement_goods_receipts', 'Purchase Order Tracking', '/store/goods-receipts', 7, 'active'),
  ('store_management', 'procurement_inventory', 'Inventory', '/store/inventory', 8, 'active')
on conflict (module_code) do update
set module_group = excluded.module_group,
    module_name = excluded.module_name,
    route = excluded.route,
    sort_order = excluded.sort_order,
    status = 'active';

commit;
