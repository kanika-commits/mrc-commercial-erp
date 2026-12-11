-- Clone-only forward hardening for the legacy service-side issue RPC.
-- The organization-scoped approval RPC remains the normal application path.
begin;

do $$
begin
  if to_regclass('public.work_order_pilot_revisions') is null
     or to_regclass('public.work_orders') is null then
    raise exception 'Issue revision hardening requires the Pilot revision and Work Order tables.';
  end if;
end $$;

create or replace function public.issue_work_order_pilot_revision(p_revision_id uuid)
returns public.work_order_pilot_revisions
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  result public.work_order_pilot_revisions;
  v_work_order_id uuid;
  v_organization_id uuid;
begin
  if p_revision_id is null then
    raise exception 'Revision is required.';
  end if;

  select r.work_order_id, r.organization_id
    into v_work_order_id, v_organization_id
    from public.work_order_pilot_revisions r
    join public.work_orders w
      on w.id = r.work_order_id
     and w.organization_id = r.organization_id
   where r.id = p_revision_id;

  if v_work_order_id is null or v_organization_id is null then
    raise exception 'Revision is outside a valid organization-owned Work Order.';
  end if;

  update public.work_order_pilot_revisions
     set status = 'superseded', updated_at = now()
   where work_order_id = v_work_order_id
     and organization_id = v_organization_id
     and status = 'issued'
     and id <> p_revision_id;

  update public.work_order_pilot_revisions
     set status = 'issued', issued_at = now(), updated_at = now()
   where id = p_revision_id
     and work_order_id = v_work_order_id
     and organization_id = v_organization_id
     and status = 'approved'
   returning * into result;

  if result.id is null then
    raise exception 'Only an approved revision can be issued';
  end if;
  return result;
end;
$$;

revoke all on function public.issue_work_order_pilot_revision(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.issue_work_order_pilot_revision(uuid)
  to service_role;

commit;
