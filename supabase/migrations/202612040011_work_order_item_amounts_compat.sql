-- Clone-only compatibility for structured Work Order line persistence.
-- Types match the existing procurement line-item monetary/quantity contract.
begin;

do $$
declare
  v_name text;
  v_type text;
  v_precision integer;
  v_scale integer;
begin
  foreach v_name in array array['quantity','unit_rate','gst_percent','basic_amount','gst_amount','line_total'] loop
    select c.data_type, c.numeric_precision, c.numeric_scale
      into v_type, v_precision, v_scale
      from information_schema.columns as c
     where c.table_schema = 'public'
       and c.table_name = 'work_order_items'
       and c.column_name = v_name;
    if v_type is null then
      execute format(
        'alter table public.work_order_items add column %I numeric(%s,%s)',
        v_name,
        case when v_name = 'quantity' then '14' when v_name = 'unit_rate' then '14' when v_name = 'gst_percent' then '5' else '14' end,
        case when v_name = 'quantity' then '3' when v_name = 'unit_rate' then '4' when v_name = 'gst_percent' then '2' else '2' end
      );
    elsif not (v_type = 'numeric' and v_precision = case when v_name = 'gst_percent' then 5 else 14 end and v_scale = case when v_name = 'quantity' then 3 when v_name = 'unit_rate' then 4 else 2 end) then
      raise exception 'work_order_items.% has an incompatible existing numeric definition; refusing to alter it', v_name;
    end if;
  end loop;
end;
$$;

commit;
