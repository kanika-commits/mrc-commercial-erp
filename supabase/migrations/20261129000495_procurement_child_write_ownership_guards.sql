-- Enforce organization ownership for every Procurement child write before
-- 202611290005 adds the composite foreign keys. This covers existing and
-- future RPC writers without granting browser access or seeding permissions.

begin;

do $$
declare
  required_table text;
begin
  foreach required_table in array array[
    'purchase_requisition_items',
    'purchase_requisition_events',
    'purchase_requisition_approval_steps',
    'purchase_requisition_line_approval_state',
    'purchase_requisition_line_approval_steps',
    'procurement_purchase_order_items',
    'procurement_purchase_order_events',
    'procurement_goods_receipt_items',
    'procurement_goods_receipt_events',
    'procurement_inventory_movements',
    'procurement_material_issue_items',
    'procurement_material_issue_events'
  ] loop
    if to_regclass('public.' || required_table) is null then
      raise exception 'Procurement child ownership guards require public.% to exist first.', required_table;
    end if;
  end loop;
end;
$$;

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

create or replace function public.enforce_procurement_child_organization()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  parent_id uuid;
  parent_organization_id uuid;
begin
  parent_id := nullif(to_jsonb(new)->>tg_argv[1], '')::uuid;
  if parent_id is null then
    raise exception 'Procurement child parent is required.';
  end if;

  execute format(
    'select organization_id from public.%I where id = $1',
    tg_argv[0]
  ) into parent_organization_id using parent_id;

  if parent_organization_id is null then
    raise exception 'Procurement child parent was not found.';
  end if;

  if new.organization_id is not null
     and new.organization_id <> parent_organization_id then
    raise exception 'Procurement child organization does not match its parent.';
  end if;

  new.organization_id := parent_organization_id;
  return new;
end;
$$;

revoke all on function public.enforce_procurement_child_organization() from public, anon, authenticated;
grant execute on function public.enforce_procurement_child_organization() to service_role;

do $$
declare
  guard record;
begin
  for guard in
    select * from (values
      ('purchase_requisition_items', 'purchase_requisitions', 'requisition_id'),
      ('purchase_requisition_events', 'purchase_requisitions', 'requisition_id'),
      ('purchase_requisition_approval_steps', 'purchase_requisitions', 'requisition_id'),
      ('purchase_requisition_line_approval_state', 'purchase_requisitions', 'requisition_id'),
      ('purchase_requisition_line_approval_steps', 'purchase_requisitions', 'requisition_id'),
      ('procurement_purchase_order_items', 'procurement_purchase_orders', 'purchase_order_id'),
      ('procurement_purchase_order_events', 'procurement_purchase_orders', 'purchase_order_id'),
      ('procurement_goods_receipt_items', 'procurement_goods_receipts', 'grn_id'),
      ('procurement_goods_receipt_events', 'procurement_goods_receipts', 'grn_id'),
      ('procurement_inventory_movements', 'procurement_inventory_balances', 'inventory_balance_id'),
      ('procurement_material_issue_items', 'procurement_material_issues', 'material_issue_id'),
      ('procurement_material_issue_events', 'procurement_material_issues', 'material_issue_id')
    ) as v(child_table, parent_table, parent_key)
  loop
    if not exists (
      select 1 from pg_trigger
       where tgrelid = ('public.' || guard.child_table)::regclass
         and tgname = guard.child_table || '_organization_guard'
         and not tgisinternal
    ) then
      execute format(
        'create trigger %I before insert or update of organization_id, %I on public.%I for each row execute function public.enforce_procurement_child_organization(%L, %L)',
        guard.child_table || '_organization_guard',
        guard.parent_key,
        guard.child_table,
        guard.parent_table,
        guard.parent_key
      );
    end if;
  end loop;
end;
$$;

commit;
