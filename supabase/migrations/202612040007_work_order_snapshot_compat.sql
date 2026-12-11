begin;

-- Clone-only compatibility for the structured Work Order form. These types
-- match the source route contract and the procurement snapshot contract.
-- Existing incompatible columns are refused; no defaults or backfills are
-- introduced.
do $$
declare
  v_column_name text;
  v_expected_data_type text;
  v_expected_udt_name text;
begin
  foreach v_column_name in array array['delivery_snapshot', 'work_order_key_terms', 'letterhead_snapshot', 'standard_terms_snapshot'] loop
    v_expected_data_type := case when v_column_name = 'standard_terms_snapshot' then 'text' else 'jsonb' end;
    v_expected_udt_name := v_expected_data_type;
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'work_orders'
        and column_name = v_column_name
    ) then
      execute format('alter table public.work_orders add column %I %s', v_column_name, v_expected_data_type);
    elsif not exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'work_orders'
        and column_name = v_column_name
        and data_type = v_expected_data_type
        and udt_name = v_expected_udt_name
    ) then
      raise exception 'work_orders.% has an incompatible existing type; refusing to alter it', v_column_name;
    end if;
  end loop;
end;
$$;

commit;
