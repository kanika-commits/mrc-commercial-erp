-- Private server-mediated storage for vendor documents.
-- No anon/authenticated storage policies are created intentionally.

begin;

insert into storage.buckets (id, name, public)
values ('Vendor-Documents', 'Vendor-Documents', false)
on conflict (id) do update set public = false;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'vendor_documents_service_role_select') then
    create policy vendor_documents_service_role_select on storage.objects for select to service_role using (bucket_id = 'Vendor-Documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'vendor_documents_service_role_insert') then
    create policy vendor_documents_service_role_insert on storage.objects for insert to service_role with check (bucket_id = 'Vendor-Documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'vendor_documents_service_role_update') then
    create policy vendor_documents_service_role_update on storage.objects for update to service_role using (bucket_id = 'Vendor-Documents') with check (bucket_id = 'Vendor-Documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'vendor_documents_service_role_delete') then
    create policy vendor_documents_service_role_delete on storage.objects for delete to service_role using (bucket_id = 'Vendor-Documents');
  end if;
end $$;

commit;
