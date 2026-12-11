-- Tenant-safe Invoice and ITC foundation.
-- This migration creates only the route-backed schema and private document
-- storage. It does not seed catalog rows, permissions, entitlements,
-- assignments, or business data.

begin;

do $$
begin
  if to_regclass('public.organizations') is null
     or to_regclass('public.companies') is null
     or to_regclass('public.vendors') is null
     or to_regclass('public.work_orders') is null then
    raise exception 'organizations, companies, vendors, and work_orders are required before invoices';
  end if;
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception 'Supabase Storage tables are required before invoice documents';
  end if;
end $$;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  ra_bill_id uuid,
  vendor_id uuid not null,
  invoice_number text not null,
  invoice_date date,
  taxable_amount numeric default 0,
  gst_rate numeric default 18,
  gst_amount numeric default 0,
  invoice_amount numeric default 0,
  status text not null default 'Draft',
  approval_status text not null default 'Pending',
  remarks text,
  created_at timestamptz not null default now(),
  work_order_id uuid,
  created_by_name text,
  created_by_email text,
  itc_claimed_by_name text,
  itc_claimed_by_email text,
  itc_claimed_at timestamptz,
  itc_rejected_by_name text,
  itc_rejected_by_email text,
  itc_rejected_at timestamptz,
  itc_rejection_reason text,
  itc_status text not null default 'Pending',
  is_deleted boolean not null default false
);

create table if not exists public.invoice_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  invoice_id uuid not null,
  file_name text,
  file_url text,
  uploaded_at timestamptz not null default now(),
  constraint invoice_documents_invoice_id_key unique (invoice_id)
);

do $$
declare
  required_column text;
begin
  foreach required_column in array array[
    'id', 'organization_id', 'vendor_id', 'invoice_number', 'invoice_date',
    'taxable_amount', 'gst_rate', 'gst_amount', 'invoice_amount', 'status',
    'approval_status', 'remarks', 'created_at', 'work_order_id',
    'created_by_name', 'created_by_email', 'itc_status', 'is_deleted'
  ] loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'invoices'
        and column_name = required_column
    ) then
      raise exception 'invoices is missing required column %', required_column;
    end if;
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.invoices'::regclass and conname = 'invoices_id_organization_key'
  ) then
    alter table public.invoices add constraint invoices_id_organization_key unique (id, organization_id);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.vendors'::regclass and conname = 'vendors_id_organization_key'
  ) then
    alter table public.vendors add constraint vendors_id_organization_key unique (id, organization_id);
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.work_orders'::regclass and conname = 'work_orders_id_organization_key'
  ) then
    alter table public.work_orders add constraint work_orders_id_organization_key unique (id, organization_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.invoices'::regclass and conname = 'invoices_organization_fk'
  ) then
    alter table public.invoices add constraint invoices_organization_fk
      foreign key (organization_id) references public.organizations(id) on delete cascade;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.invoices'::regclass and conname = 'invoices_vendor_organization_fk'
  ) then
    alter table public.invoices add constraint invoices_vendor_organization_fk
      foreign key (vendor_id, organization_id) references public.vendors(id, organization_id) on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.invoices'::regclass and conname = 'invoices_work_order_organization_fk'
  ) then
    alter table public.invoices add constraint invoices_work_order_organization_fk
      foreign key (work_order_id, organization_id) references public.work_orders(id, organization_id) on delete restrict;
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.invoice_documents'::regclass and conname = 'invoice_documents_invoice_organization_fk'
  ) then
    alter table public.invoice_documents add constraint invoice_documents_invoice_organization_fk
      foreign key (invoice_id, organization_id) references public.invoices(id, organization_id) on delete cascade;
  end if;
end $$;

create index if not exists invoices_organization_idx on public.invoices (organization_id);
create index if not exists invoices_vendor_organization_idx on public.invoices (organization_id, vendor_id);
create index if not exists invoices_work_order_organization_idx on public.invoices (organization_id, work_order_id);
create index if not exists invoices_approval_status_idx on public.invoices (organization_id, approval_status);
create index if not exists invoices_itc_status_idx on public.invoices (organization_id, itc_status);
create index if not exists invoice_documents_organization_idx on public.invoice_documents (organization_id);

alter table public.invoices enable row level security;
alter table public.invoice_documents enable row level security;
revoke all on table public.invoices from public, anon, authenticated;
revoke all on table public.invoice_documents from public, anon, authenticated;
grant all on table public.invoices to service_role;
grant all on table public.invoice_documents to service_role;

insert into storage.buckets (id, name, public)
values ('invoice-documents', 'invoice-documents', false)
on conflict (id) do update set public = false;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'invoice_documents_service_role_select') then
    create policy invoice_documents_service_role_select on storage.objects for select to service_role using (bucket_id = 'invoice-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'invoice_documents_service_role_insert') then
    create policy invoice_documents_service_role_insert on storage.objects for insert to service_role with check (bucket_id = 'invoice-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'invoice_documents_service_role_update') then
    create policy invoice_documents_service_role_update on storage.objects for update to service_role using (bucket_id = 'invoice-documents') with check (bucket_id = 'invoice-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'invoice_documents_service_role_delete') then
    create policy invoice_documents_service_role_delete on storage.objects for delete to service_role using (bucket_id = 'invoice-documents');
  end if;
end $$;

commit;
