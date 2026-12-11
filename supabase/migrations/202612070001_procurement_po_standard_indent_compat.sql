-- Allow the non-RFQ Purchase Order flow to consume either supported
-- requisition workflow without weakening tenant or company/site ownership.
-- The API still supplies the exact organization, company, and site scope,
-- and the lookup path exposes only approved lines with remaining quantity.
do $$
declare
  v_definition text;
begin
  select pg_get_functiondef('public.create_procurement_purchase_order_draft_atomic(text,uuid,uuid,uuid,uuid,jsonb,uuid,text,jsonb,jsonb,jsonb)'::regprocedure)
    into v_definition;

  if v_definition is null then
    raise exception 'Purchase Order draft RPC is missing.';
  end if;

  if position('r.procurement_flow=''billing_engineer''' in v_definition) = 0
     and position('r.procurement_flow = ''billing_engineer''' in v_definition) = 0 then
    raise exception 'Purchase Order draft RPC does not have the expected flow guard.';
  end if;

  v_definition := replace(
    v_definition,
    'r.procurement_flow=''billing_engineer''',
    'r.procurement_flow in (''standard'', ''billing_engineer'')'
  );
  v_definition := replace(
    v_definition,
    'r.procurement_flow = ''billing_engineer''',
    'r.procurement_flow in (''standard'', ''billing_engineer'')'
  );

  execute v_definition;
end $$;

do $$
declare
  v_definition text;
begin
  select pg_get_functiondef('public.create_procurement_purchase_order_draft_idempotent_atomic(text,uuid,uuid,uuid,uuid,jsonb,uuid,text,jsonb,jsonb,jsonb,uuid)'::regprocedure)
    into v_definition;

  if v_definition is null then
    raise exception 'Idempotent Purchase Order draft RPC is missing.';
  end if;

  -- The idempotent wrapper delegates to the atomic function; verify the
  -- wrapper remains present without replacing unrelated logic.
  if position('create_procurement_purchase_order_draft_atomic' in v_definition) = 0 then
    raise exception 'Idempotent Purchase Order draft RPC has an unexpected body.';
  end if;
end $$;
