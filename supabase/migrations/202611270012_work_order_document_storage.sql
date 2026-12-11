-- Private Storage foundation for pending Work Order documents.
-- The application accesses this bucket only through the server service role.
-- Restrictive policies continue to deny browser roles even if a future broad
-- permissive Storage policy is added elsewhere.

begin;

insert into storage.buckets (id, name, public)
values ('work-order-documents', 'work-order-documents', false)
on conflict (id) do update set public = false;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'work_order_documents_deny_browser_select'
  ) then
    execute $policy$
      create policy work_order_documents_deny_browser_select
        on storage.objects as restrictive
        for select to public
        using (bucket_id <> 'work-order-documents')
    $policy$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'work_order_documents_deny_browser_insert'
  ) then
    execute $policy$
      create policy work_order_documents_deny_browser_insert
        on storage.objects as restrictive
        for insert to public
        with check (bucket_id <> 'work-order-documents')
    $policy$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'work_order_documents_deny_browser_update'
  ) then
    execute $policy$
      create policy work_order_documents_deny_browser_update
        on storage.objects as restrictive
        for update to public
        using (bucket_id <> 'work-order-documents')
        with check (bucket_id <> 'work-order-documents')
    $policy$;
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'work_order_documents_deny_browser_delete'
  ) then
    execute $policy$
      create policy work_order_documents_deny_browser_delete
        on storage.objects as restrictive
        for delete to public
        using (bucket_id <> 'work-order-documents')
    $policy$;
  end if;
end $$;

do $$
declare
  v_policy text;
begin
  foreach v_policy in array array[
    'work_order_documents_deny_browser_select',
    'work_order_documents_deny_browser_insert',
    'work_order_documents_deny_browser_update',
    'work_order_documents_deny_browser_delete'
  ] loop
    if not exists (
      select 1 from pg_policies
      where schemaname = 'storage'
        and tablename = 'objects'
        and policyname = v_policy
        and permissive = 'RESTRICTIVE'
        and array_to_string(roles, ',') = 'public'
        and case
          when v_policy like '%_insert' then coalesce(with_check, '') like '%bucket_id <> ''work-order-documents''%'
          when v_policy like '%_update' then coalesce(qual, '') like '%bucket_id <> ''work-order-documents''%'
            and coalesce(with_check, '') like '%bucket_id <> ''work-order-documents''%'
          else coalesce(qual, '') like '%bucket_id <> ''work-order-documents''%'
        end
    ) then
      raise exception 'Existing Storage policy % is missing or incompatible.', v_policy;
    end if;
  end loop;
end $$;

commit;
