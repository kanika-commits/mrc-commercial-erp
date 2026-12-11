begin;

-- Clone-only compatibility for the authenticated Work Order creator identity.
-- Work Order revision records use the same nullable uuid/no-default contract.
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'work_orders' and column_name = 'created_by'
  ) then
    alter table public.work_orders add column created_by uuid;
  else
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'work_orders' and column_name = 'created_by'
        and data_type = 'uuid' and column_default is null
    ) then
      raise exception 'work_orders.created_by has an incompatible existing type/default; refusing to alter it';
    end if;
  end if;
end;
$$;

commit;
