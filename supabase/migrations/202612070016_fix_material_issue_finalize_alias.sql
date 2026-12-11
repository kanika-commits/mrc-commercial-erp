-- Clone-only compatibility repair: avoid PL/pgSQL variable/table-alias
-- ambiguity in the existing atomic Material Issue finalizer.
create or replace function public.finalize_procurement_material_issue_atomic(p_issue_id uuid, p_actor jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  h public.procurement_material_issues%rowtype;
  i record;
  b public.procurement_inventory_balances%rowtype;
  v_movement_id uuid;
begin
  select * into h from public.procurement_material_issues where id = p_issue_id for update;
  if not found then raise exception 'Material Issue was not found.'; end if;
  if h.status <> 'draft' then raise exception 'Only Draft Material Issues can be finalized.'; end if;
  if not exists (select 1 from public.procurement_material_issue_items where material_issue_id = p_issue_id) then
    raise exception 'At least one material issue item is required.';
  end if;

  for i in
    select ii.id as issue_item_id, ii.inventory_balance_id, ii.stock_identity_key,
           ii.material_item_id, ii.source_purchase_order_item_id, ii.item_code_snapshot,
           ii.item_name_snapshot, ii.specification_snapshot, ii.make_snapshot, ii.uom_snapshot,
           ii.issue_quantity, ib.id as balance_id, ib.organization_id as balance_organization_id,
           ib.company_id as balance_company_id, ib.site_id as balance_site_id,
           ib.quantity_on_hand
      from public.procurement_material_issue_items ii
      join public.procurement_inventory_balances ib on ib.id = ii.inventory_balance_id
     where ii.material_issue_id = p_issue_id
     order by ib.id, ii.id
     for update of ib
  loop
    if i.balance_organization_id <> h.organization_id or i.balance_company_id <> h.company_id or i.balance_site_id <> h.site_id then
      raise exception 'Material Issue item is outside the selected scope.';
    end if;
    if i.issue_quantity <= 0 then raise exception 'Issue quantity must be positive.'; end if;
    if i.quantity_on_hand < i.issue_quantity then raise exception 'Insufficient stock for %.', i.item_name_snapshot; end if;

    insert into public.procurement_inventory_movements(
      organization_id, company_id, site_id, stock_identity_key, inventory_balance_id,
      material_item_id, source_purchase_order_item_id, item_code_snapshot, item_name_snapshot,
      specification_snapshot, make_snapshot, uom_snapshot, movement_type, quantity_out,
      source_type, source_id, source_item_id, movement_date, actor_id, actor_name, actor_email
    ) values (
      h.organization_id, h.company_id, h.site_id, i.stock_identity_key, i.balance_id,
      i.material_item_id, i.source_purchase_order_item_id, i.item_code_snapshot, i.item_name_snapshot,
      i.specification_snapshot, i.make_snapshot, i.uom_snapshot, 'material_issue', i.issue_quantity,
      'material_issue', h.id, i.issue_item_id, current_date,
      nullif(p_actor->>'user_id', '')::uuid, p_actor->>'name', p_actor->>'email'
    ) on conflict (source_type, source_item_id, movement_type) do nothing returning id into v_movement_id;

    if v_movement_id is not null then
      update public.procurement_inventory_balances
         set quantity_on_hand = quantity_on_hand - i.issue_quantity,
             total_issued = total_issued + i.issue_quantity,
             last_movement_at = now(), updated_at = now()
       where id = i.balance_id;
    end if;
  end loop;

  update public.procurement_material_issues
     set status = 'finalized', finalized_at = now(), finalized_by = nullif(p_actor->>'user_id', '')::uuid,
         updated_at = now(), updated_by = nullif(p_actor->>'user_id', '')::uuid,
         updated_by_name = p_actor->>'name', updated_by_email = p_actor->>'email'
   where id = h.id;
  return jsonb_build_object('issue_id', h.id, 'status', 'finalized');
end;
$$;
