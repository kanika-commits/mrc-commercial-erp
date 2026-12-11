begin;

-- The original HR phase-1 migration is partially present in ERP Clone Local:
-- core employee tables exist, but the reimbursement tables do not. Do not
-- rerun that migration because it grants browser CRUD and copies permissions.
-- No checked-in clone migration defines a compatible public.payments(id)
-- table, so payout linkage remains deferred to a later reviewed migration.

create table if not exists public.reimbursement_claims (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid references public.sites(id) on delete set null,
  employee_id uuid not null references public.hr_employees(id) on delete restrict,
  claim_number text not null,
  claim_date date not null,
  claim_type text,
  description text,
  amount numeric not null default 0,
  gst_amount numeric not null default 0,
  total_amount numeric not null default 0,
  approved_amount numeric,
  status text not null default 'Draft',
  approval_status text not null default 'Pending',
  submitted_at timestamptz,
  approved_by uuid,
  approved_by_name text,
  approved_by_email text,
  approved_at timestamptz,
  rejected_by uuid,
  rejected_by_name text,
  rejected_by_email text,
  rejected_at timestamptz,
  rejection_reason text,
  created_by uuid,
  created_by_name text,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  updated_at timestamptz,
  drive_folder_id text,
  drive_folder_url text,
  drive_sync_status text,
  drive_sync_error text,
  unique (organization_id, claim_number)
);

create table if not exists public.reimbursement_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  reimbursement_claim_id uuid not null references public.reimbursement_claims(id) on delete cascade,
  document_type text,
  file_name text,
  file_url text,
  file_path text,
  mime_type text,
  uploaded_by uuid,
  uploaded_by_name text,
  uploaded_by_email text,
  uploaded_at timestamptz not null default now(),
  drive_file_id text,
  drive_file_url text
);

create table if not exists public.reimbursement_status_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  reimbursement_claim_id uuid not null references public.reimbursement_claims(id) on delete cascade,
  from_status text,
  to_status text not null,
  action text not null,
  remarks text,
  changed_by uuid,
  changed_by_name text,
  changed_by_email text,
  changed_at timestamptz not null default now()
);

create index if not exists reimbursement_claims_organization_idx
  on public.reimbursement_claims (organization_id);
create index if not exists reimbursement_claims_company_idx
  on public.reimbursement_claims (company_id);
create index if not exists reimbursement_claims_site_idx
  on public.reimbursement_claims (site_id);
create index if not exists reimbursement_claims_employee_idx
  on public.reimbursement_claims (employee_id);
create index if not exists reimbursement_claims_approval_status_idx
  on public.reimbursement_claims (approval_status);
create index if not exists reimbursement_claims_status_idx
  on public.reimbursement_claims (status);
create index if not exists reimbursement_claims_drive_sync_status_idx
  on public.reimbursement_claims (drive_sync_status);
create index if not exists reimbursement_documents_claim_idx
  on public.reimbursement_documents (reimbursement_claim_id);
create index if not exists reimbursement_documents_organization_idx
  on public.reimbursement_documents (organization_id);
create index if not exists reimbursement_status_history_claim_idx
  on public.reimbursement_status_history (reimbursement_claim_id);
create index if not exists reimbursement_status_history_organization_idx
  on public.reimbursement_status_history (organization_id);

-- Reimbursement routes use the server-side admin client and tenant helpers.
-- No browser table grants or organization entitlement changes are made here.
alter table public.reimbursement_claims enable row level security;
alter table public.reimbursement_documents enable row level security;
alter table public.reimbursement_status_history enable row level security;
revoke all on table public.reimbursement_claims from public, anon, authenticated;
revoke all on table public.reimbursement_documents from public, anon, authenticated;
revoke all on table public.reimbursement_status_history from public, anon, authenticated;
grant all on table public.reimbursement_claims to service_role;
grant all on table public.reimbursement_documents to service_role;
grant all on table public.reimbursement_status_history to service_role;

insert into storage.buckets (id, name, public)
values ('reimbursement-documents', 'reimbursement-documents', false)
on conflict (id) do update set public = false;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'reimbursement_documents_service_role_select') then
    create policy reimbursement_documents_service_role_select on storage.objects for select to service_role using (bucket_id = 'reimbursement-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'reimbursement_documents_service_role_insert') then
    create policy reimbursement_documents_service_role_insert on storage.objects for insert to service_role with check (bucket_id = 'reimbursement-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'reimbursement_documents_service_role_update') then
    create policy reimbursement_documents_service_role_update on storage.objects for update to service_role using (bucket_id = 'reimbursement-documents') with check (bucket_id = 'reimbursement-documents');
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'reimbursement_documents_service_role_delete') then
    create policy reimbursement_documents_service_role_delete on storage.objects for delete to service_role using (bucket_id = 'reimbursement-documents');
  end if;
end $$;

commit;
