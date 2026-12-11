-- Tenant-safe Debit Note foundation for the existing commercial routes.
-- Contractor-recovery behavior remains separate and is not enabled here.

begin;

do $$
begin
  if to_regclass('public.organizations') is null
     or to_regclass('public.vendors') is null
     or to_regclass('public.work_orders') is null
     or to_regclass('public.procurement_purchase_orders') is null then
    raise exception 'organizations, vendors, work_orders, and procurement_purchase_orders are required before Debit Notes';
  end if;
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception 'Supabase Storage tables are required before Debit Note documents';
  end if;
end $$;

create table if not exists public.debit_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid,
  work_order_id uuid,
  ra_bill_id uuid,
  vendor_id uuid,
  debit_note_number text not null,
  debit_note_date date,
  debit_note_type text,
  reason text,
  gross_amount numeric default 0,
  gst_amount numeric default 0,
  total_amount numeric default 0,
  status text not null default 'Draft',
  approval_status text not null default 'Pending',
  created_by_name text,
  created_by_email text,
  approved_by_name text,
  approved_by_email text,
  approved_at timestamptz,
  rejected_by_name text,
  rejected_by_email text,
  rejected_at timestamptz,
  rejection_reason text,
  created_at timestamptz not null default now(),
  is_deleted boolean not null default false,
  source_purchase_order_id uuid,
  source_purchase_order_documents jsonb not null default '[]'::jsonb
);

create table if not exists public.debit_note_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid,
  debit_note_id uuid,
  file_name text,
  file_url text,
  uploaded_at timestamptz default now()
);

create table if not exists public.debit_note_rejections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  debit_note_id uuid not null,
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
  if not exists (select 1 from pg_constraint where conrelid = 'public.procurement_purchase_orders'::regclass and conname = 'procurement_purchase_orders_id_organization_key') then
    alter table public.procurement_purchase_orders add constraint procurement_purchase_orders_id_organization_key unique (id, organization_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.debit_notes'::regclass and conname = 'debit_notes_id_organization_key') then
    alter table public.debit_notes add constraint debit_notes_id_organization_key unique (id, organization_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.debit_notes'::regclass and conname = 'debit_notes_organization_fk') then
    alter table public.debit_notes add constraint debit_notes_organization_fk foreign key (organization_id) references public.organizations(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.debit_notes'::regclass and conname = 'debit_notes_work_order_organization_fk') then
    alter table public.debit_notes add constraint debit_notes_work_order_organization_fk foreign key (work_order_id, organization_id) references public.work_orders(id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.debit_notes'::regclass and conname = 'debit_notes_vendor_organization_fk') then
    alter table public.debit_notes add constraint debit_notes_vendor_organization_fk foreign key (vendor_id, organization_id) references public.vendors(id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.debit_notes'::regclass and conname = 'debit_notes_source_po_organization_fk') then
    alter table public.debit_notes add constraint debit_notes_source_po_organization_fk foreign key (source_purchase_order_id, organization_id) references public.procurement_purchase_orders(id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.debit_note_documents'::regclass and conname = 'debit_note_documents_note_organization_fk') then
    alter table public.debit_note_documents add constraint debit_note_documents_note_organization_fk foreign key (debit_note_id, organization_id) references public.debit_notes(id, organization_id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.debit_note_rejections'::regclass and conname = 'debit_note_rejections_note_organization_fk') then
    alter table public.debit_note_rejections add constraint debit_note_rejections_note_organization_fk foreign key (debit_note_id, organization_id) references public.debit_notes(id, organization_id) on delete cascade;
  end if;
end $$;

create index if not exists debit_notes_organization_idx on public.debit_notes (organization_id);
create index if not exists debit_notes_work_order_organization_idx on public.debit_notes (organization_id, work_order_id);
create index if not exists debit_notes_source_po_organization_idx on public.debit_notes (organization_id, source_purchase_order_id);
create index if not exists debit_notes_approval_status_idx on public.debit_notes (organization_id, approval_status);
create index if not exists debit_note_documents_organization_idx on public.debit_note_documents (organization_id);
create index if not exists debit_note_rejections_organization_idx on public.debit_note_rejections (organization_id);

alter table public.debit_notes enable row level security;
alter table public.debit_note_documents enable row level security;
alter table public.debit_note_rejections enable row level security;
revoke all on table public.debit_notes, public.debit_note_documents, public.debit_note_rejections from public, anon, authenticated;
grant all on table public.debit_notes, public.debit_note_documents, public.debit_note_rejections to service_role;

insert into storage.buckets (id, name, public)
values ('debit-note-documents', 'debit-note-documents', false)
on conflict (id) do update set public = false;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'debit_note_documents_service_role_select') then
    create policy debit_note_documents_service_role_select on storage.objects for select to service_role using (bucket_id = 'debit-note-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'debit_note_documents_service_role_insert') then
    create policy debit_note_documents_service_role_insert on storage.objects for insert to service_role with check (bucket_id = 'debit-note-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'debit_note_documents_service_role_update') then
    create policy debit_note_documents_service_role_update on storage.objects for update to service_role using (bucket_id = 'debit-note-documents') with check (bucket_id = 'debit-note-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'debit_note_documents_service_role_delete') then
    create policy debit_note_documents_service_role_delete on storage.objects for delete to service_role using (bucket_id = 'debit-note-documents');
  end if;
end $$;

commit;
