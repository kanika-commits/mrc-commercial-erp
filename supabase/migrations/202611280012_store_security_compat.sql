begin;

-- Compatibility replacement for 202609070004. The original catalog and
-- global role-permission inserts are intentionally omitted. Catalog rows are
-- managed separately and permissions are provisioned per organization role.

alter table public.procurement_goods_receipts enable row level security;
alter table public.procurement_goods_receipt_items enable row level security;
alter table public.procurement_goods_receipt_events enable row level security;
alter table public.procurement_goods_receipt_documents enable row level security;
alter table public.procurement_goods_receipt_verified_values enable row level security;
alter table public.procurement_inventory_balances enable row level security;
alter table public.procurement_inventory_movements enable row level security;
alter table public.procurement_material_issues enable row level security;
alter table public.procurement_material_issue_items enable row level security;
alter table public.procurement_material_issue_events enable row level security;

revoke all on table public.procurement_goods_receipts, public.procurement_goods_receipt_items, public.procurement_goods_receipt_events,
  public.procurement_goods_receipt_documents, public.procurement_goods_receipt_verified_values, public.procurement_inventory_balances,
  public.procurement_inventory_movements, public.procurement_material_issues, public.procurement_material_issue_items,
  public.procurement_material_issue_events from public, anon, authenticated;
grant all on table public.procurement_goods_receipts, public.procurement_goods_receipt_items, public.procurement_goods_receipt_events,
  public.procurement_goods_receipt_documents, public.procurement_goods_receipt_verified_values, public.procurement_inventory_balances,
  public.procurement_inventory_movements, public.procurement_material_issues, public.procurement_material_issue_items,
  public.procurement_material_issue_events to service_role;

revoke all on function public.next_procurement_goods_receipt_number(uuid, date), public.recalculate_goods_receipt_weight_reconciliation(uuid),
  public.refresh_goods_receipt_weight_reconciliation_from_verified_value(), public.reconcile_goods_receipt_item_weight(),
  public.prevent_finalized_goods_receipt_mutation(), public.finalize_procurement_goods_receipt_atomic(uuid, jsonb),
  public.next_procurement_material_issue_number(uuid, date), public.procurement_inventory_identity_key(uuid, uuid, text, text, text),
  public.prevent_procurement_inventory_movement_mutation(), public.post_procurement_inventory_receipt(uuid, jsonb),
  public.trg_post_procurement_inventory_receipt(), public.prevent_finalized_procurement_material_issue_mutation(),
  public.finalize_procurement_material_issue_atomic(uuid, jsonb) from public, anon, authenticated;

grant execute on function public.next_procurement_goods_receipt_number(uuid, date), public.finalize_procurement_goods_receipt_atomic(uuid, jsonb),
  public.next_procurement_material_issue_number(uuid, date), public.finalize_procurement_material_issue_atomic(uuid, jsonb) to service_role;

insert into storage.buckets(id, name, public)
values ('procurement-rfq-quotation-documents', 'procurement-rfq-quotation-documents', false)
on conflict (id) do update set public = false;

commit;
