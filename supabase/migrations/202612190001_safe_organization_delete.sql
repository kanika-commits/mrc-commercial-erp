create or replace function public.delete_unused_organization(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_table record;
  v_count bigint;
  v_blockers jsonb := '{}'::jsonb;
begin
  if p_organization_id = '3b65abde-9f9f-4f1b-bd40-fa261a76920b'::uuid then
    return jsonb_build_object('deleted', false, 'error', 'The active MRC organization cannot be deleted.');
  end if;

  if not exists (select 1 from public.organizations where id = p_organization_id) then
    return jsonb_build_object('deleted', false, 'error', 'Organization was not found.');
  end if;

  for v_table in
    select n.nspname as schema_name, c.relname as table_name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'organization_id' and not a.attisdropped
    where c.relkind in ('r', 'p')
      and n.nspname = 'public'
      and c.relname not in ('organizations', 'organization_modules')
  loop
    execute format('select count(*) from %I.%I where organization_id = $1', v_table.schema_name, v_table.table_name)
      into v_count using p_organization_id;
    if v_count > 0 then
      v_blockers := v_blockers || jsonb_build_object(v_table.table_name, v_count);
    end if;
  end loop;

  if v_blockers <> '{}'::jsonb then
    return jsonb_build_object(
      'deleted', false,
      'error', 'Organization cannot be deleted because protected records or users are linked to it.',
      'linked_counts', v_blockers
    );
  end if;

  delete from public.organization_modules where organization_id = p_organization_id;
  delete from public.organizations where id = p_organization_id;
  return jsonb_build_object('deleted', true, 'organization_id', p_organization_id);
end;
$$;

revoke all on function public.delete_unused_organization(uuid) from public;
grant execute on function public.delete_unused_organization(uuid) to service_role;
