-- Tenant-safe RA Bills foundation for the existing commercial routes.
-- No catalog, permission, entitlement, assignment, or business-data writes.

begin;

do $$
begin
  if to_regclass('public.organizations') is null
     or to_regclass('public.vendors') is null
     or to_regclass('public.work_orders') is null then
    raise exception 'organizations, vendors, and work_orders are required before RA Bills';
  end if;
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception 'Supabase Storage tables are required before RA Bill documents';
  end if;
end $$;

create table if not exists public.ra_bills (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  work_order_id uuid not null,
  vendor_id uuid not null,
  ra_number text not null,
  ra_date date,
  gross_amount numeric(15,2),
  recovery_amount numeric(15,2) default 0,
  retention_amount numeric(15,2) default 0,
  net_amount numeric(15,2),
  status text not null default 'draft',
  approval_status text not null default 'pending',
  remarks text,
  created_at timestamptz not null default now(),
  created_by_name text,
  created_by_email text,
  approved_by_name text,
  approved_by_email text,
  approved_at timestamptz,
  rejected_by_name text,
  rejected_by_email text,
  rejected_at timestamptz,
  rejection_reason text,
  gst_rate numeric default 0,
  gst_amount numeric default 0,
  is_deleted boolean not null default false
);

create table if not exists public.ra_bill_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  ra_bill_id uuid not null,
  file_name text,
  file_url text,
  file_path text,
  uploaded_at timestamptz not null default now()
);

create table if not exists public.ra_bill_rejections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  ra_bill_id uuid not null,
  rejected_by_name text,
  rejected_by_email text,
  rejection_reason text not null,
  rejected_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.vendors'::regclass and conname = 'vendors_id_organization_key') then
    alter table public.vendors add constraint vendors_id_organization_key unique (id, organization_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.work_orders'::regclass and conname = 'work_orders_id_organization_key') then
    alter table public.work_orders add constraint work_orders_id_organization_key unique (id, organization_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.ra_bills'::regclass and conname = 'ra_bills_id_organization_key') then
    alter table public.ra_bills add constraint ra_bills_id_organization_key unique (id, organization_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.ra_bills'::regclass and conname = 'ra_bills_organization_fk') then
    alter table public.ra_bills add constraint ra_bills_organization_fk foreign key (organization_id) references public.organizations(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.ra_bills'::regclass and conname = 'ra_bills_work_order_organization_fk') then
    alter table public.ra_bills add constraint ra_bills_work_order_organization_fk foreign key (work_order_id, organization_id) references public.work_orders(id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.ra_bills'::regclass and conname = 'ra_bills_vendor_organization_fk') then
    alter table public.ra_bills add constraint ra_bills_vendor_organization_fk foreign key (vendor_id, organization_id) references public.vendors(id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.ra_bill_documents'::regclass and conname = 'ra_bill_documents_bill_organization_fk') then
    alter table public.ra_bill_documents add constraint ra_bill_documents_bill_organization_fk foreign key (ra_bill_id, organization_id) references public.ra_bills(id, organization_id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.ra_bill_rejections'::regclass and conname = 'ra_bill_rejections_bill_organization_fk') then
    alter table public.ra_bill_rejections add constraint ra_bill_rejections_bill_organization_fk foreign key (ra_bill_id, organization_id) references public.ra_bills(id, organization_id) on delete cascade;
  end if;
end $$;

create index if not exists ra_bills_organization_idx on public.ra_bills (organization_id);
create index if not exists ra_bills_work_order_organization_idx on public.ra_bills (organization_id, work_order_id);
create index if not exists ra_bills_vendor_organization_idx on public.ra_bills (organization_id, vendor_id);
create index if not exists ra_bills_approval_status_idx on public.ra_bills (organization_id, approval_status);
create index if not exists ra_bill_documents_organization_idx on public.ra_bill_documents (organization_id);
create index if not exists ra_bill_rejections_organization_idx on public.ra_bill_rejections (organization_id);

alter table public.ra_bills enable row level security;
alter table public.ra_bill_documents enable row level security;
alter table public.ra_bill_rejections enable row level security;
revoke all on table public.ra_bills, public.ra_bill_documents, public.ra_bill_rejections from public, anon, authenticated;
grant all on table public.ra_bills, public.ra_bill_documents, public.ra_bill_rejections to service_role;

insert into storage.buckets (id, name, public)
values ('ra-bill-documents', 'ra-bill-documents', false)
on conflict (id) do update set public = false;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'ra_bill_documents_service_role_select') then
    create policy ra_bill_documents_service_role_select on storage.objects for select to service_role using (bucket_id = 'ra-bill-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'ra_bill_documents_service_role_insert') then
    create policy ra_bill_documents_service_role_insert on storage.objects for insert to service_role with check (bucket_id = 'ra-bill-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'ra_bill_documents_service_role_update') then
    create policy ra_bill_documents_service_role_update on storage.objects for update to service_role using (bucket_id = 'ra-bill-documents') with check (bucket_id = 'ra-bill-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'ra_bill_documents_service_role_delete') then
    create policy ra_bill_documents_service_role_delete on storage.objects for delete to service_role using (bucket_id = 'ra-bill-documents');
  end if;
end $$;

commit;
