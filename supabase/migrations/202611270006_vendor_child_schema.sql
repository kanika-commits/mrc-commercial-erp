-- Source-only forward foundation for the tenant-scoped Vendor Master slice.
-- The definitions match the checked-in historical schema candidate, with
-- composite parent ownership constraints added for the clone.
-- This migration does not create Storage buckets or enable Drive documents.

begin;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.vendors'::regclass
      and conname = 'vendors_id_organization_key'
  ) then
    alter table public.vendors
      add constraint vendors_id_organization_key unique (id, organization_id);
  end if;
end $$;

create table if not exists public.vendor_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_id uuid not null,
  contact_name text not null,
  contact_number text not null,
  email text,
  designation text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  constraint vendor_contacts_vendor_organization_fk
    foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete cascade
);

create table if not exists public.vendor_bank_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_id uuid not null,
  account_holder_name text,
  account_number text,
  ifsc_code text,
  bank_name text,
  branch_name text,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  constraint vendor_bank_accounts_vendor_organization_fk
    foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete cascade
);

create table if not exists public.vendor_document_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  document_type text not null,
  label text not null,
  is_required boolean not null default false,
  allow_multiple boolean not null default false,
  allowed_file_types text[] not null default array['pdf','jpg','jpeg','png'],
  created_at timestamptz not null default now(),
  constraint vendor_document_rules_organization_type_key unique (organization_id, document_type)
);

create table if not exists public.vendor_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_id uuid not null,
  document_type text not null,
  file_name text,
  file_url text,
  uploaded_at timestamptz not null default now(),
  document_number text,
  expiry_date date,
  remarks text,
  is_verified boolean default false,
  verified_at timestamptz,
  constraint vendor_documents_vendor_organization_fk
    foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete cascade,
  constraint vendor_documents_document_type_check check (document_type in ('PAN','GST_CERTIFICATE','AADHAAR_CIN','BANK_PROOF','MSME_CERTIFICATE','PAN_AADHAAR_ATTACHMENT','ADDITIONAL_DOCUMENT'))
);

create table if not exists public.vendor_gstins (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_id uuid not null,
  gstin text not null,
  state_code text,
  state_name text,
  is_primary boolean default false,
  created_at timestamptz default now(),
  constraint vendor_gstins_vendor_organization_fk
    foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete cascade,
  constraint vendor_gstins_organization_gstin_key unique (organization_id, gstin)
);

create table if not exists public.vendor_msme_details (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_id uuid not null,
  is_registered boolean not null default false,
  msme_number text,
  msme_type text,
  certificate_expiry_date date,
  certificate_document_id uuid,
  created_at timestamptz not null default now(),
  constraint vendor_msme_vendor_organization_fk
    foreign key (vendor_id, organization_id)
    references public.vendors(id, organization_id) on delete cascade,
  constraint vendor_msme_certificate_document_fk
    foreign key (certificate_document_id) references public.vendor_documents(id) on delete set null
);

create index if not exists vendor_contacts_organization_vendor_idx on public.vendor_contacts(organization_id, vendor_id);
create index if not exists vendor_bank_accounts_organization_vendor_idx on public.vendor_bank_accounts(organization_id, vendor_id);
create index if not exists vendor_documents_organization_vendor_idx on public.vendor_documents(organization_id, vendor_id);
create index if not exists vendor_gstins_organization_vendor_idx on public.vendor_gstins(organization_id, vendor_id);
create index if not exists vendor_msme_organization_vendor_idx on public.vendor_msme_details(organization_id, vendor_id);

do $$ declare t text; begin
  foreach t in array array['vendor_contacts','vendor_bank_accounts','vendor_document_rules','vendor_documents','vendor_gstins','vendor_msme_details'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

commit;
