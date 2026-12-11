-- Clone compatibility for the Purchase Order purpose contract.
-- The PO API and recovery trigger both persist this field; preserve the
-- existing default for older clone schemas.
alter table public.procurement_purchase_orders
  add column if not exists purpose text not null default 'General Purchase';
