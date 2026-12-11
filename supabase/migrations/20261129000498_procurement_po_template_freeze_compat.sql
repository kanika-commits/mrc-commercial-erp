-- The successful 202609060002 draft RPC already contains the template-freeze
-- behavior intended by the failed 202608310003 migration.  The historical
-- migration expected an older function body and must not be retried.
-- This forward-only compatibility step verifies the installed final function
-- and makes no data or function-body changes.

begin;

do $$
declare
  v_definition text;
  v_signature constant text := 'public.create_procurement_purchase_order_draft_atomic(text,uuid,uuid,uuid,uuid,jsonb,uuid,text,jsonb,jsonb,jsonb)';
begin
  select pg_get_functiondef(to_regprocedure(v_signature))
    into v_definition;

  if v_definition is null then
    raise exception 'Expected Purchase Order draft RPC was not found.';
  end if;

  if position('t.organization_id = p_organization_id' in v_definition) = 0
     or position('t.company_id = p_company_id' in v_definition) = 0
     or position('t.status = ''active''' in v_definition) = 0
     or position('t.is_default' in v_definition) = 0
     or position('v.status = ''active''' in v_definition) = 0
     or position('v.readiness_status = ''ready''' in v_definition) = 0
     or position('No Ready default Purchase Order template is configured' in v_definition) = 0
     or position('v_template_id, v_template_version_id, v_template_snapshot' in v_definition) = 0
     or position('v_terms_snapshot jsonb' in v_definition) = 0
     or position('template_id, template_version_id, template_snapshot' in v_definition) = 0
     or position('v_template_id, v_template_version_id, v_template_snapshot' in v_definition) = 0
     or position('Selected Standard Terms Set is invalid for the selected company.' in v_definition) = 0
  then
    raise exception 'Purchase Order draft RPC does not contain the verified organization-scoped template freeze behavior.';
  end if;
end;
$$;

commit;
