begin;

-- Preview-only scoped compatibility layer for the live six-argument PO RPC.
-- Compatibility layer for the live six-argument PO RPC.  The live wrapper
-- owns freeze_projection behavior and delegates status transitions to the
-- five-argument legacy RPC; preserve that contract and add only the approved
-- company/designation snapshot on approval.
do $$
begin
  if to_regclass('public.hr_employee_company_assignments') is null then
    raise exception 'Company Assignments foundation must be applied first.';
  end if;
  if to_regclass('public.hr_employee_user_links') is null then
    raise exception 'Employee-link migration 202612180002 must be applied first.';
  end if;
  if to_regprocedure('public.transition_procurement_purchase_order_atomic(uuid,uuid,text,jsonb,text,jsonb)') is null then
    raise exception 'Live six-argument PO transition RPC is required.';
  end if;
  if to_regprocedure('public.transition_procurement_purchase_order_legacy_atomic(uuid,uuid,text,jsonb,text)') is null then
    raise exception 'Live five-argument legacy PO transition RPC is required.';
  end if;
end $$;

alter table public.procurement_purchase_orders
  add column if not exists approved_by_employee_id uuid references public.hr_employees(id) on delete set null,
  add column if not exists approved_by_company_id uuid references public.companies(id) on delete set null,
  add column if not exists approved_by_company_name text,
  add column if not exists approved_by_designation_id uuid references public.hr_designations(id) on delete set null,
  add column if not exists approved_by_designation_name text,
  add column if not exists approved_signature_profile_id uuid references public.employee_signature_profiles(id) on delete set null;

create or replace function public.transition_procurement_purchase_order_atomic(
  p_purchase_order_id uuid,
  p_organization_id uuid,
  p_action text,
  p_actor jsonb,
  p_note text default null::text,
  p_freeze_projection jsonb default null::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_po public.procurement_purchase_orders%rowtype;
  v_employee public.hr_employees%rowtype;
  v_assignment public.hr_employee_company_assignments%rowtype;
  v_company_name text;
  v_designation_name text;
  v_signature_id uuid;
  v_actor_email text;
  v_item jsonb;
  v_item_id uuid;
  v_identity jsonb := coalesce(p_freeze_projection->'_identity', '{}'::jsonb);
begin
  if p_action = 'submit' and p_freeze_projection is not null then
    select * into v_po from public.procurement_purchase_orders
     where id = p_purchase_order_id and organization_id = p_organization_id for update;
    if not found then raise exception 'Purchase Order was not found.'; end if;
    if v_po.revision_no <> 0 or v_po.previous_revision_id is not null then
      raise exception 'Live master freezing is available only for the original R-0 Purchase Order.';
    end if;
    if v_po.status not in ('draft','sent_back') then
      raise exception 'Only Draft or Sent Back Purchase Orders can freeze live masters.';
    end if;
    if nullif(v_identity->>'company_id','')::uuid is distinct from v_po.company_id
       or nullif(v_identity->>'site_id','')::uuid is distinct from v_po.site_id
       or nullif(v_identity->>'vendor_id','')::uuid is distinct from v_po.vendor_id then
      raise exception 'Purchase Order master identity changed while it was being submitted.';
    end if;
    if p_freeze_projection->'vendor_snapshot' is null or p_freeze_projection->'delivery_snapshot' is null then
      raise exception 'The current Purchase Order master projection is incomplete.';
    end if;
    update public.procurement_purchase_orders
       set vendor_name_snapshot = p_freeze_projection->>'vendor_name_snapshot',
           vendor_snapshot = p_freeze_projection->'vendor_snapshot',
           delivery_snapshot = p_freeze_projection->'delivery_snapshot'
     where id = v_po.id;
    for v_item in select value from jsonb_array_elements(coalesce(p_freeze_projection->'items','[]'::jsonb)) loop
      v_item_id := nullif(v_item->>'id','')::uuid;
      if v_item_id is not null then
        update public.procurement_purchase_order_items
           set item_code_snapshot = coalesce(v_item->>'item_code_snapshot', item_code_snapshot),
               item_name_snapshot = coalesce(nullif(v_item->>'item_name_snapshot',''), item_name_snapshot),
               uom_snapshot = coalesce(nullif(v_item->>'uom_snapshot',''), uom_snapshot)
         where id = v_item_id and purchase_order_id = v_po.id and item_id is not null;
        if not found then raise exception 'A linked Purchase Order item could not be frozen.'; end if;
      end if;
    end loop;
  end if;

  if p_action = 'approve' then
    select * into v_po from public.procurement_purchase_orders
     where id = p_purchase_order_id and organization_id = p_organization_id for update;
    if not found then raise exception 'Purchase Order was not found.'; end if;
    select p.email into v_actor_email
      from public.profiles p
     where p.id = nullif(p_actor->>'user_id','')::uuid;
    select e.* into v_employee
      from public.hr_employees e
      left join public.hr_employee_user_links l
        on l.employee_id = e.id
       and l.organization_id = p_organization_id
       and l.user_id = nullif(p_actor->>'user_id','')::uuid
     where e.organization_id = p_organization_id
       and e.status = 'active'
       and (
         l.employee_id is not null
         or (
           v_actor_email is not null
           and lower(trim(e.email)) = lower(trim(v_actor_email))
           and exists (
             select 1
               from public.organization_memberships m
              where m.organization_id = p_organization_id
                and m.user_id = nullif(p_actor->>'user_id','')::uuid
                and m.membership_status = 'active'
           )
         )
       )
     order by (l.employee_id is not null) desc, e.id
     limit 1;
    if not found then raise exception 'No active employee profile is configured for this approver.'; end if;
    select a.* into v_assignment
      from public.hr_employee_company_assignments a
      join public.hr_designations d on d.id = a.designation_id
     where a.employee_id = v_employee.id and a.organization_id = p_organization_id
       and a.company_id = v_po.company_id and a.status = 'active'
       and (a.effective_from is null or a.effective_from <= current_date)
       and (a.effective_to is null or a.effective_to >= current_date)
       and d.organization_id = p_organization_id and d.status = 'active';
    if not found then raise exception 'No active designation is configured for this employee under the selected PO company.'; end if;
    select designation_name into v_designation_name from public.hr_designations where id = v_assignment.designation_id and organization_id = p_organization_id;
    select company_name into v_company_name from public.companies where id = v_po.company_id and organization_id = p_organization_id;
    select id into v_signature_id from public.employee_signature_profiles where employee_id = v_employee.id and organization_id = p_organization_id and is_active = true order by updated_at desc nulls last, created_at desc limit 1;
    update public.procurement_purchase_orders set
      approved_by_employee_id = v_employee.id,
      approved_by_company_id = v_po.company_id,
      approved_by_company_name = v_company_name,
      approved_by_designation_id = v_assignment.designation_id,
      approved_by_designation_name = v_designation_name,
      approved_signature_profile_id = v_signature_id,
      updated_at = now()
     where id = v_po.id;
  end if;

  return public.transition_procurement_purchase_order_legacy_atomic(
    p_purchase_order_id, p_organization_id, p_action, p_actor, p_note
  );
end;
$$;

revoke all on function public.transition_procurement_purchase_order_atomic(uuid,uuid,text,jsonb,text,jsonb) from public, anon, authenticated;
grant execute on function public.transition_procurement_purchase_order_atomic(uuid,uuid,text,jsonb,text,jsonb) to service_role;

commit;
