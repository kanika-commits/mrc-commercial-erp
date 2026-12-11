begin;

-- Procurement routes use the service role, so the database must still bind
-- every child row to the same organization as its parent. This migration is
-- intentionally a hardening delta: it does not seed catalog rows, roles,
-- permissions, assignments, or entitlements.
do $$
declare
  required_table text;
begin
  foreach required_table in array array[
    'procurement_uoms',
    'procurement_items',
    'purchase_requisitions',
    'purchase_requisition_items',
    'purchase_requisition_events',
    'purchase_requisition_approval_steps',
    'purchase_requisition_line_approval_state',
    'purchase_requisition_line_approval_steps',
    'procurement_purchase_orders',
    'procurement_purchase_order_items',
    'procurement_purchase_order_events',
    'procurement_goods_receipts',
    'procurement_goods_receipt_items',
    'procurement_goods_receipt_events',
    'procurement_inventory_balances',
    'procurement_inventory_movements',
    'procurement_material_issues',
    'procurement_material_issue_items',
    'procurement_material_issue_events'
  ] loop
    if to_regclass('public.' || required_table) is null then
      raise exception 'Procurement ownership hardening requires public.% to exist first.', required_table;
    end if;
  end loop;
end;
$$;

-- Composite parent keys allow a child foreign key to enforce both identity
-- and organization ownership without changing existing single-column APIs.
create unique index if not exists procurement_uoms_id_org_uidx
  on public.procurement_uoms (id, organization_id);
create unique index if not exists procurement_items_id_org_uidx
  on public.procurement_items (id, organization_id);
create unique index if not exists purchase_requisitions_id_org_uidx
  on public.purchase_requisitions (id, organization_id);
create unique index if not exists procurement_purchase_orders_id_org_uidx
  on public.procurement_purchase_orders (id, organization_id);
create unique index if not exists procurement_goods_receipts_id_org_uidx
  on public.procurement_goods_receipts (id, organization_id);
create unique index if not exists procurement_inventory_balances_id_org_uidx
  on public.procurement_inventory_balances (id, organization_id);
create unique index if not exists procurement_material_issues_id_org_uidx
  on public.procurement_material_issues (id, organization_id);

alter table public.purchase_requisition_items
  add column if not exists organization_id uuid;
alter table public.purchase_requisition_events
  add column if not exists organization_id uuid;
alter table public.purchase_requisition_approval_steps
  add column if not exists organization_id uuid;
alter table public.purchase_requisition_line_approval_state
  add column if not exists organization_id uuid;
alter table public.purchase_requisition_line_approval_steps
  add column if not exists organization_id uuid;
alter table public.procurement_purchase_order_items
  add column if not exists organization_id uuid;
alter table public.procurement_purchase_order_events
  add column if not exists organization_id uuid;
alter table public.procurement_goods_receipt_items
  add column if not exists organization_id uuid;
alter table public.procurement_goods_receipt_events
  add column if not exists organization_id uuid;
alter table public.procurement_inventory_movements
  add column if not exists organization_id uuid;
alter table public.procurement_material_issue_items
  add column if not exists organization_id uuid;
alter table public.procurement_material_issue_events
  add column if not exists organization_id uuid;

update public.purchase_requisition_items i
set organization_id = r.organization_id
from public.purchase_requisitions r
where r.id = i.requisition_id and i.organization_id is null;
update public.purchase_requisition_events e
set organization_id = r.organization_id
from public.purchase_requisitions r
where r.id = e.requisition_id and e.organization_id is null;
update public.purchase_requisition_approval_steps s
set organization_id = r.organization_id
from public.purchase_requisitions r
where r.id = s.requisition_id and s.organization_id is null;
update public.purchase_requisition_line_approval_state s
set organization_id = r.organization_id
from public.purchase_requisitions r
where r.id = s.requisition_id and s.organization_id is null;
update public.purchase_requisition_line_approval_steps s
set organization_id = r.organization_id
from public.purchase_requisitions r
where r.id = s.requisition_id and s.organization_id is null;
update public.procurement_purchase_order_items i
set organization_id = p.organization_id
from public.procurement_purchase_orders p
where p.id = i.purchase_order_id and i.organization_id is null;
update public.procurement_purchase_order_events e
set organization_id = p.organization_id
from public.procurement_purchase_orders p
where p.id = e.purchase_order_id and e.organization_id is null;
update public.procurement_goods_receipt_items i
set organization_id = g.organization_id
from public.procurement_goods_receipts g
where g.id = i.grn_id and i.organization_id is null;
update public.procurement_goods_receipt_events e
set organization_id = g.organization_id
from public.procurement_goods_receipts g
where g.id = e.grn_id and e.organization_id is null;
update public.procurement_inventory_movements m
set organization_id = b.organization_id
from public.procurement_inventory_balances b
where b.id = m.inventory_balance_id and m.organization_id is null;
update public.procurement_material_issue_items i
set organization_id = m.organization_id
from public.procurement_material_issues m
where m.id = i.material_issue_id and i.organization_id is null;
update public.procurement_material_issue_events e
set organization_id = m.organization_id
from public.procurement_material_issues m
where m.id = e.material_issue_id and e.organization_id is null;

-- NULLs or mismatches are deliberately left for validation diagnostics; the
-- NOT VALID constraints protect all subsequent writes without claiming that
-- existing legacy rows are clean.
alter table public.purchase_requisition_items alter column organization_id set not null;
alter table public.purchase_requisition_events alter column organization_id set not null;
alter table public.purchase_requisition_approval_steps alter column organization_id set not null;
alter table public.purchase_requisition_line_approval_state alter column organization_id set not null;
alter table public.purchase_requisition_line_approval_steps alter column organization_id set not null;
alter table public.procurement_purchase_order_items alter column organization_id set not null;
alter table public.procurement_purchase_order_events alter column organization_id set not null;
alter table public.procurement_goods_receipt_items alter column organization_id set not null;
alter table public.procurement_goods_receipt_events alter column organization_id set not null;
alter table public.procurement_inventory_movements alter column organization_id set not null;
alter table public.procurement_material_issue_items alter column organization_id set not null;
alter table public.procurement_material_issue_events alter column organization_id set not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'purchase_requisition_items_requisition_org_fk') then
    alter table public.purchase_requisition_items add constraint purchase_requisition_items_requisition_org_fk
      foreign key (requisition_id, organization_id) references public.purchase_requisitions(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'purchase_requisition_items_item_org_fk') then
    alter table public.purchase_requisition_items add constraint purchase_requisition_items_item_org_fk
      foreign key (item_id, organization_id) references public.procurement_items(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'purchase_requisition_items_uom_org_fk') then
    alter table public.purchase_requisition_items add constraint purchase_requisition_items_uom_org_fk
      foreign key (uom_id, organization_id) references public.procurement_uoms(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'purchase_requisition_events_requisition_org_fk') then
    alter table public.purchase_requisition_events add constraint purchase_requisition_events_requisition_org_fk
      foreign key (requisition_id, organization_id) references public.purchase_requisitions(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'purchase_requisition_approval_steps_requisition_org_fk') then
    alter table public.purchase_requisition_approval_steps add constraint purchase_requisition_approval_steps_requisition_org_fk
      foreign key (requisition_id, organization_id) references public.purchase_requisitions(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'purchase_requisition_line_state_requisition_org_fk') then
    alter table public.purchase_requisition_line_approval_state add constraint purchase_requisition_line_state_requisition_org_fk
      foreign key (requisition_id, organization_id) references public.purchase_requisitions(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'purchase_requisition_line_steps_requisition_org_fk') then
    alter table public.purchase_requisition_line_approval_steps add constraint purchase_requisition_line_steps_requisition_org_fk
      foreign key (requisition_id, organization_id) references public.purchase_requisitions(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'procurement_po_items_purchase_order_org_fk') then
    alter table public.procurement_purchase_order_items add constraint procurement_po_items_purchase_order_org_fk
      foreign key (purchase_order_id, organization_id) references public.procurement_purchase_orders(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'procurement_po_events_purchase_order_org_fk') then
    alter table public.procurement_purchase_order_events add constraint procurement_po_events_purchase_order_org_fk
      foreign key (purchase_order_id, organization_id) references public.procurement_purchase_orders(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'procurement_grn_items_grn_org_fk') then
    alter table public.procurement_goods_receipt_items add constraint procurement_grn_items_grn_org_fk
      foreign key (grn_id, organization_id) references public.procurement_goods_receipts(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'procurement_grn_events_grn_org_fk') then
    alter table public.procurement_goods_receipt_events add constraint procurement_grn_events_grn_org_fk
      foreign key (grn_id, organization_id) references public.procurement_goods_receipts(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'procurement_inventory_movements_balance_org_fk') then
    alter table public.procurement_inventory_movements add constraint procurement_inventory_movements_balance_org_fk
      foreign key (inventory_balance_id, organization_id) references public.procurement_inventory_balances(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'procurement_material_issue_items_issue_org_fk') then
    alter table public.procurement_material_issue_items add constraint procurement_material_issue_items_issue_org_fk
      foreign key (material_issue_id, organization_id) references public.procurement_material_issues(id, organization_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'procurement_material_issue_events_issue_org_fk') then
    alter table public.procurement_material_issue_events add constraint procurement_material_issue_events_issue_org_fk
      foreign key (material_issue_id, organization_id) references public.procurement_material_issues(id, organization_id) not valid;
  end if;
end;
$$;

alter table public.purchase_requisition_items enable row level security;
alter table public.purchase_requisition_events enable row level security;
alter table public.purchase_requisition_approval_steps enable row level security;
alter table public.purchase_requisition_line_approval_state enable row level security;
alter table public.purchase_requisition_line_approval_steps enable row level security;
alter table public.procurement_purchase_order_items enable row level security;
alter table public.procurement_purchase_order_events enable row level security;
alter table public.procurement_goods_receipt_items enable row level security;
alter table public.procurement_goods_receipt_events enable row level security;
alter table public.procurement_inventory_movements enable row level security;
alter table public.procurement_material_issue_items enable row level security;
alter table public.procurement_material_issue_events enable row level security;

grant all on public.purchase_requisition_items to service_role;
grant all on public.purchase_requisition_events to service_role;
grant all on public.purchase_requisition_approval_steps to service_role;
grant all on public.purchase_requisition_line_approval_state to service_role;
grant all on public.purchase_requisition_line_approval_steps to service_role;
grant all on public.procurement_purchase_order_items to service_role;
grant all on public.procurement_purchase_order_events to service_role;
grant all on public.procurement_goods_receipt_items to service_role;
grant all on public.procurement_goods_receipt_events to service_role;
grant all on public.procurement_inventory_movements to service_role;
grant all on public.procurement_material_issue_items to service_role;
grant all on public.procurement_material_issue_events to service_role;

commit;
