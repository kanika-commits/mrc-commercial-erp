-- Clone-only compatibility for the structured Work Order form.
-- The application contract persists this optional line note as text.
begin;

do $$
begin
  if not exists (
    select 1
    from information_schema.columns as c
    where c.table_schema = 'public'
      and c.table_name = 'work_order_items'
      and c.column_name = 'additional_description_snapshot'
  ) then
    alter table public.work_order_items
      add column additional_description_snapshot text;
  else
    if not exists (
      select 1
      from information_schema.columns as c
      where c.table_schema = 'public'
        and c.table_name = 'work_order_items'
        and c.column_name = 'additional_description_snapshot'
        and c.data_type = 'text'
        and c.is_nullable = 'YES'
    ) then
      raise exception 'work_order_items.additional_description_snapshot has an incompatible existing definition; refusing to alter it';
    end if;
  end if;
end;
$$;

commit;
