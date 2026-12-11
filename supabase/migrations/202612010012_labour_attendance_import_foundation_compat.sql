begin;

-- Clone-only replacement for 202607240002_create_labour_attendance_import.sql.
-- The historical migration also seeds catalog rows and global super-admin
-- permissions. This compatibility migration does not.

do $$
declare
  required_table text;
begin
  foreach required_table in array array[
    'organizations', 'companies', 'sites', 'labour_contractor_profiles',
    'labour_workers', 'labour_deployments'
  ] loop
    if to_regclass('public.' || required_table) is null then
      raise exception 'Labour import prerequisite is missing: public.%', required_table;
    end if;
  end loop;
end $$;

create table if not exists public.labour_attendance_import_batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  selected_company_id uuid references public.companies(id),
  selected_site_id uuid references public.sites(id),
  selected_contractor_profile_id uuid references public.labour_contractor_profiles(id),
  selected_period_month date,
  import_format text not null check (import_format in ('monthly_muster', 'transaction')),
  source_file_name text not null,
  source_file_hash text,
  source_file_size bigint,
  source_sheet_name text,
  status text not null default 'uploaded' check (status in ('uploaded', 'validated', 'executed', 'failed', 'cancelled')),
  mapping jsonb not null default '{}'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_by_name text,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  executed_by uuid,
  executed_by_name text,
  executed_by_email text,
  executed_at timestamptz
);

create table if not exists public.labour_attendance_import_rows (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.labour_attendance_import_batches(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  source_row_number integer not null,
  source_column text,
  raw_data jsonb not null default '{}'::jsonb,
  normalized_data jsonb not null default '{}'::jsonb,
  labour_code text,
  worker_name text,
  attendance_date date,
  attendance_code text,
  matched_labour_worker_id uuid references public.labour_workers(id) on delete set null,
  matched_deployment_id uuid references public.labour_deployments(id) on delete set null,
  matched_company_id uuid references public.companies(id) on delete set null,
  matched_site_id uuid references public.sites(id) on delete set null,
  validation_status text not null default 'pending' check (validation_status in ('pending', 'ready', 'warning', 'blocked', 'executed', 'failed')),
  validation_errors text[] not null default '{}'::text[],
  validation_warnings text[] not null default '{}'::text[],
  selected_action text not null default 'import' check (selected_action in ('import', 'skip')),
  execution_status text not null default 'pending' check (execution_status in ('pending', 'executed', 'failed', 'skipped')),
  imported_attendance_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists labour_attendance_import_batches_org_idx
  on public.labour_attendance_import_batches (organization_id, created_at desc);
create index if not exists labour_attendance_import_rows_batch_idx
  on public.labour_attendance_import_rows (batch_id, validation_status, execution_status);
create unique index if not exists labour_attendance_import_rows_source_uidx
  on public.labour_attendance_import_rows (batch_id, source_row_number, (coalesce(source_column, '')));
create index if not exists labour_attendance_import_rows_worker_date_idx
  on public.labour_attendance_import_rows (matched_labour_worker_id, attendance_date);

do $$
begin
  alter table public.labour_attendance_import_batches enable row level security;
  alter table public.labour_attendance_import_rows enable row level security;
  revoke all on table public.labour_attendance_import_batches from public, anon, authenticated;
  revoke all on table public.labour_attendance_import_rows from public, anon, authenticated;
  grant all on table public.labour_attendance_import_batches to service_role;
  grant all on table public.labour_attendance_import_rows to service_role;
end $$;

commit;
