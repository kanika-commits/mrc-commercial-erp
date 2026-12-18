begin;

-- Data-preserving rollback: restore the exact captured live six-argument function.
-- Do not drop assignment tables or PO snapshot columns.
CREATE OR REPLACE FUNCTION public.transition_procurement_purchase_order_atomic(p_purchase_order_id uuid, p_organization_id uuid, p_action text, p_actor jsonb, p_note text DEFAULT NULL::text, p_freeze_projection jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_po public.procurement_purchase_orders%rowtype;
  v_item jsonb;
  v_item_id uuid;
  v_identity jsonb := coalesce(p_freeze_projection->'_identity', '{}'::jsonb);
begin
  if p_action = 'submit' and p_freeze_projection is not null then
    select * into v_po
      from public.procurement_purchase_orders
     where id = p_purchase_order_id
       and organization_id = p_organization_id
     for update;
    if not found then raise exception 'Purchase Order was not found.'; end if;
    if v_po.revision_no <> 0 or v_po.previous_revision_id is not null then
      raise exception 'Live master freezing is available only for the original R-0 Purchase Order.';
    end if;
    if v_po.status not in ('draft', 'sent_back') then
      raise exception 'Only Draft or Sent Back Purchase Orders can freeze live masters.';
    end if;
    if nullif(v_identity->>'company_id', '')::uuid is distinct from v_po.company_id
       or nullif(v_identity->>'site_id', '')::uuid is distinct from v_po.site_id
       or nullif(v_identity->>'vendor_id', '')::uuid is distinct from v_po.vendor_id then
      raise exception 'Purchase Order master identity changed while it was being submitted.';
    end if;
    if p_freeze_projection->'vendor_snapshot' is null
       or p_freeze_projection->'delivery_snapshot' is null then
      raise exception 'The current Purchase Order master projection is incomplete.';
    end if;
    update public.procurement_purchase_orders
       set vendor_name_snapshot = p_freeze_projection->>'vendor_name_snapshot',
           vendor_snapshot = p_freeze_projection->'vendor_snapshot',
           delivery_snapshot = p_freeze_projection->'delivery_snapshot'
     where id = v_po.id;
    for v_item in select value from jsonb_array_elements(coalesce(p_freeze_projection->'items', '[]'::jsonb)) loop
      v_item_id := nullif(v_item->>'id', '')::uuid;
      if v_item_id is not null then
        update public.procurement_purchase_order_items
           set item_code_snapshot = coalesce(v_item->>'item_code_snapshot', item_code_snapshot),
               item_name_snapshot = coalesce(nullif(v_item->>'item_name_snapshot', ''), item_name_snapshot),
               uom_snapshot = coalesce(nullif(v_item->>'uom_snapshot', ''), uom_snapshot)
         where id = v_item_id
           and purchase_order_id = v_po.id
           and item_id is not null;
        if not found then raise exception 'A linked Purchase Order item could not be frozen.'; end if;
      end if;
    end loop;
  end if;
  return public.transition_procurement_purchase_order_legacy_atomic(
    p_purchase_order_id, p_organization_id, p_action, p_actor, p_note
  );
end;
$function$;

revoke all on function public.transition_procurement_purchase_order_atomic(uuid,uuid,text,jsonb,text,jsonb) from public, anon, authenticated;
grant execute on function public.transition_procurement_purchase_order_atomic(uuid,uuid,text,jsonb,text,jsonb) to service_role;
commit;
