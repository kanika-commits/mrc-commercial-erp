begin;

-- Compatibility replacement for 202607200006 and 202607210001.  These
-- foundations are server-owned; they intentionally do not copy permissions or
-- grant browser table access.
do $$
declare
  required_table text;
begin
  foreach required_table in array array['organizations','companies','sites','hr_departments','hr_designations','hr_employees','employee_documents'] loop
    if to_regclass(format('public.%I', required_table)) is null then
      raise exception 'HR import compatibility requires public.% to exist first.', required_table;
    end if;
  end loop;
end $$;

create table if not exists public.employee_import_batches (
  id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations(id) on delete set null,
  source_file_name text not null, source_file_size bigint, source_file_hash text, source_sheet_name text,
  status text not null default 'draft', mapping jsonb not null default '{}'::jsonb, summary jsonb not null default '{}'::jsonb,
  notes text, created_by uuid, created_by_name text, created_by_email text, created_at timestamptz not null default now(),
  updated_by uuid, updated_by_name text, updated_by_email text, updated_at timestamptz not null default now(),
  executed_by uuid, executed_by_name text, executed_by_email text, executed_at timestamptz,
  constraint employee_import_batches_status_check check (status in ('draft','validated','ready','executing','completed','completed_with_errors','failed','cancelled'))
);
create index if not exists idx_employee_import_batches_org_created on public.employee_import_batches (organization_id, created_at desc);
create index if not exists idx_employee_import_batches_status on public.employee_import_batches (status, created_at desc);

create table if not exists public.employee_import_rows (
  id uuid primary key default gen_random_uuid(), batch_id uuid not null references public.employee_import_batches(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null, source_sheet_name text, source_row_number integer not null,
  source_row_hash text not null, raw_data jsonb not null default '{}'::jsonb, normalized_data jsonb not null default '{}'::jsonb,
  mapping_status text not null default 'unmapped', validation_status text not null default 'pending', import_status text not null default 'pending',
  errors jsonb not null default '[]'::jsonb, warnings jsonb not null default '[]'::jsonb,
  matched_company_id uuid references public.companies(id) on delete set null, matched_site_id uuid references public.sites(id) on delete set null,
  matched_department_id uuid references public.hr_departments(id) on delete set null, matched_designation_id uuid references public.hr_designations(id) on delete set null,
  matched_employee_id uuid references public.hr_employees(id) on delete set null, imported_employee_id uuid references public.hr_employees(id) on delete set null,
  import_result jsonb not null default '{}'::jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), imported_at timestamptz,
  constraint employee_import_rows_mapping_status_check check (mapping_status in ('unmapped','mapped','needs_review')),
  constraint employee_import_rows_validation_status_check check (validation_status in ('pending','valid','invalid','warning')),
  constraint employee_import_rows_import_status_check check (import_status in ('pending','imported','skipped','failed'))
);
create unique index if not exists uniq_employee_import_rows_batch_source_row on public.employee_import_rows (batch_id, source_row_number);
create unique index if not exists uniq_employee_import_rows_batch_hash on public.employee_import_rows (batch_id, source_row_hash);
create index if not exists idx_employee_import_rows_batch_status on public.employee_import_rows (batch_id, validation_status, import_status);
create index if not exists idx_employee_import_rows_employee on public.employee_import_rows (imported_employee_id);

create table if not exists public.employee_compliance_records (
  id uuid primary key default gen_random_uuid(), organization_id uuid references public.organizations(id) on delete set null,
  employee_id uuid not null references public.hr_employees(id) on delete cascade, import_batch_id uuid references public.employee_import_batches(id) on delete set null,
  import_row_id uuid references public.employee_import_rows(id) on delete set null, record_type text not null, record_number text, record_name text,
  issue_date date, expiry_date date, issuing_authority text, metadata jsonb not null default '{}'::jsonb, source text not null default 'manual',
  status text not null default 'active', created_by uuid, created_by_name text, created_by_email text, created_at timestamptz not null default now(),
  updated_by uuid, updated_by_name text, updated_by_email text, updated_at timestamptz not null default now(),
  constraint employee_compliance_records_source_check check (source in ('manual','import','system')),
  constraint employee_compliance_records_status_check check (status in ('active','inactive','deleted'))
);
create unique index if not exists uniq_employee_compliance_records_import_row_type on public.employee_compliance_records (import_row_id, record_type) where import_row_id is not null;
create index if not exists idx_employee_compliance_records_employee on public.employee_compliance_records (employee_id, record_type, status);
create index if not exists idx_employee_compliance_records_org on public.employee_compliance_records (organization_id, created_at desc);

create table if not exists public.employee_document_import_batches (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete restrict,
  company_id uuid not null references public.companies(id) on delete restrict, site_id uuid not null references public.sites(id) on delete restrict,
  original_file_name text not null, source_file_size bigint, source_file_hash text, sheet_name text,
  status text not null default 'uploaded', mapping jsonb not null default '{}'::jsonb, summary jsonb not null default '{}'::jsonb, notes text,
  created_by uuid, created_by_name text, created_by_email text, created_at timestamptz not null default now(), updated_by uuid, updated_by_name text, updated_by_email text, updated_at timestamptz not null default now(), completed_at timestamptz,
  constraint employee_document_import_batches_status_check check (status in ('uploaded','validated','ready','executing','completed','completed_with_errors','failed','cancelled'))
);
create table if not exists public.employee_document_import_rows (
  id uuid primary key default gen_random_uuid(), batch_id uuid not null references public.employee_document_import_batches(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete restrict, source_sheet_name text, source_row_number integer not null,
  employee_code text, employee_name text, source_site text, matched_employee_id uuid references public.hr_employees(id) on delete set null,
  source_column text not null, source_cell_value text, source_drive_url text not null, drive_file_id text, document_type text not null,
  document_metadata jsonb not null default '{}'::jsonb, selected_action text not null default 'pending', validation_status text not null default 'pending',
  validation_errors jsonb not null default '[]'::jsonb, validation_warnings jsonb not null default '[]'::jsonb, execution_status text not null default 'pending', execution_error text,
  source_file_name text, source_mime_type text, source_size_bytes bigint, created_employee_document_id uuid references public.employee_documents(id) on delete set null,
  executed_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint employee_document_import_rows_validation_status_check check (validation_status in ('pending','ready','warning','invalid')),
  constraint employee_document_import_rows_execution_status_check check (execution_status in ('pending','imported','skipped','failed')),
  constraint employee_document_import_rows_selected_action_check check (selected_action in ('pending','skip','new_version'))
);
create index if not exists idx_employee_document_import_batches_org_created on public.employee_document_import_batches (organization_id, created_at desc);
create index if not exists idx_employee_document_import_batches_site on public.employee_document_import_batches (site_id, created_at desc);
create index if not exists idx_employee_document_import_rows_batch on public.employee_document_import_rows (batch_id, source_row_number);
create index if not exists idx_employee_document_import_rows_execution on public.employee_document_import_rows (batch_id, execution_status, validation_status);
create index if not exists idx_employee_document_import_rows_employee on public.employee_document_import_rows (matched_employee_id);
create index if not exists idx_employee_document_import_rows_drive_file on public.employee_document_import_rows (drive_file_id);
create unique index if not exists uniq_employee_document_import_rows_batch_url_column on public.employee_document_import_rows (batch_id, source_row_number, source_column, source_drive_url);

do $$
declare
  table_name text;
begin
  foreach table_name in array array['employee_import_batches','employee_import_rows','employee_compliance_records','employee_document_import_batches','employee_document_import_rows'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
    execute format('grant all on table public.%I to service_role', table_name);
  end loop;
end $$;

commit;
