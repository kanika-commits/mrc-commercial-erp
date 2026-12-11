-- Tenant-safe Payment foundation.
-- Depends on the reviewed invoice and Company Bank Accounts foundations.
-- No catalog, permission, entitlement, assignment, or data writes occur.

begin;

do $$
begin
  if to_regclass('public.organizations') is null
     or to_regclass('public.companies') is null
     or to_regclass('public.vendors') is null
     or to_regclass('public.work_orders') is null
     or to_regclass('public.invoices') is null
     or to_regclass('public.company_bank_accounts') is null then
    raise exception 'payment foundation requires organizations, companies, vendors, work_orders, invoices, and company_bank_accounts';
  end if;
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception 'Supabase Storage tables are required before payment documents';
  end if;
end $$;

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  work_order_id uuid,
  vendor_id uuid,
  invoice_id uuid,
  payment_number text not null,
  payment_date date,
  payment_amount numeric default 0,
  payment_mode text,
  utr_number text,
  status text not null default 'Draft',
  remarks text,
  created_at timestamptz not null default now(),
  total_payment numeric default 0,
  tds_amount numeric default 0,
  transferred_amount numeric default 0,
  payment_type text,
  from_account_no text,
  reference_number text,
  company_bank_account_id uuid,
  created_by_name text,
  created_by_email text,
  created_at_user timestamptz,
  company_id uuid,
  is_deleted boolean not null default false
);

create table if not exists public.payment_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid,
  payment_id uuid,
  file_name text,
  file_url text,
  uploaded_at timestamptz default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.companies'::regclass and conname = 'companies_id_organization_key') then
    alter table public.companies add constraint companies_id_organization_key unique (id, organization_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.company_bank_accounts'::regclass and conname = 'company_bank_accounts_id_organization_key') then
    alter table public.company_bank_accounts add constraint company_bank_accounts_id_organization_key unique (id, organization_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.payments'::regclass and conname = 'payments_id_organization_key') then
    alter table public.payments add constraint payments_id_organization_key unique (id, organization_id);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.payments'::regclass and conname = 'payments_organization_fk') then
    alter table public.payments add constraint payments_organization_fk
      foreign key (organization_id) references public.organizations(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.payments'::regclass and conname = 'payments_work_order_organization_fk') then
    alter table public.payments add constraint payments_work_order_organization_fk
      foreign key (work_order_id, organization_id) references public.work_orders(id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.payments'::regclass and conname = 'payments_vendor_organization_fk') then
    alter table public.payments add constraint payments_vendor_organization_fk
      foreign key (vendor_id, organization_id) references public.vendors(id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.payments'::regclass and conname = 'payments_invoice_organization_fk') then
    alter table public.payments add constraint payments_invoice_organization_fk
      foreign key (invoice_id, organization_id) references public.invoices(id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.payments'::regclass and conname = 'payments_company_organization_fk') then
    alter table public.payments add constraint payments_company_organization_fk
      foreign key (company_id, organization_id) references public.companies(id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.payments'::regclass and conname = 'payments_bank_account_organization_fk') then
    alter table public.payments add constraint payments_bank_account_organization_fk
      foreign key (company_bank_account_id, organization_id) references public.company_bank_accounts(id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.payment_documents'::regclass and conname = 'payment_documents_payment_organization_fk') then
    alter table public.payment_documents add constraint payment_documents_payment_organization_fk
      foreign key (payment_id, organization_id) references public.payments(id, organization_id) on delete cascade;
  end if;
end $$;

create index if not exists payments_organization_idx on public.payments (organization_id);
create index if not exists payments_invoice_organization_idx on public.payments (organization_id, invoice_id);
create index if not exists payments_work_order_organization_idx on public.payments (organization_id, work_order_id);
create index if not exists payments_bank_account_organization_idx on public.payments (organization_id, company_bank_account_id);
create index if not exists payment_documents_organization_idx on public.payment_documents (organization_id);

alter table public.payments enable row level security;
alter table public.payment_documents enable row level security;
revoke all on table public.payments from public, anon, authenticated;
revoke all on table public.payment_documents from public, anon, authenticated;
grant all on table public.payments to service_role;
grant all on table public.payment_documents to service_role;

insert into storage.buckets (id, name, public)
values ('payment-documents', 'payment-documents', false)
on conflict (id) do update set public = false;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'payment_documents_service_role_select') then
    create policy payment_documents_service_role_select on storage.objects for select to service_role using (bucket_id = 'payment-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'payment_documents_service_role_insert') then
    create policy payment_documents_service_role_insert on storage.objects for insert to service_role with check (bucket_id = 'payment-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'payment_documents_service_role_update') then
    create policy payment_documents_service_role_update on storage.objects for update to service_role using (bucket_id = 'payment-documents') with check (bucket_id = 'payment-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'payment_documents_service_role_delete') then
    create policy payment_documents_service_role_delete on storage.objects for delete to service_role using (bucket_id = 'payment-documents');
  end if;
end $$;

commit;
