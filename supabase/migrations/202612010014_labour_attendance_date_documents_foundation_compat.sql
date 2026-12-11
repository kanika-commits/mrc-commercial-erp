begin;

-- Clone-only replacement for 202608130001.
-- Server-owned table: no browser grants, catalog writes, or assignments.
create extension if not exists pgcrypto;

do $$
declare required_table text;
begin
  foreach required_table in array array['organizations','companies','sites','labour_attendance_periods'] loop
    if to_regclass('public.' || required_table) is null then
      raise exception 'Missing Labour document prerequisite: public.%', required_table;
    end if;
  end loop;
end $$;

do $$
begin
  if to_regclass('public.labour_attendance_date_documents') is not null
     and not exists (
       select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname = 'labour_attendance_date_documents'
         and c.relkind in ('r','p')
     ) then
    raise exception 'public.labour_attendance_date_documents is not a table or partitioned table';
  end if;
end $$;

create table if not exists public.labour_attendance_date_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  period_id uuid not null references public.labour_attendance_periods(id) on delete restrict,
  attendance_date date not null,
  storage_provider text not null default 'supabase',
  storage_bucket text not null,
  storage_key text not null,
  original_file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  checksum text,
  is_active boolean not null default true,
  replaced_by_document_id uuid references public.labour_attendance_date_documents(id) on delete set null,
  uploaded_by uuid,
  uploaded_by_name text,
  uploaded_by_email text,
  uploaded_at timestamptz not null default now(),
  deleted_by uuid,
  deleted_by_name text,
  deleted_by_email text,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint labour_attendance_date_documents_pdf_chk check (mime_type = 'application/pdf')
);

do $$
declare missing_columns text;
begin
  select string_agg(required_column, ', ' order by required_column) into missing_columns
  from (values
    ('organization_id'),('company_id'),('site_id'),('period_id'),('attendance_date'),
    ('storage_bucket'),('storage_key'),('mime_type'),('size_bytes'),('is_active')
  ) required(required_column)
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = 'labour_attendance_date_documents'
      and c.column_name = required.required_column
  );
  if missing_columns is not null then
    raise exception 'Incompatible Labour document table; missing columns: %', missing_columns;
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from public.labour_attendance_date_documents
    where organization_id is null or company_id is null or site_id is null
       or period_id is null or storage_bucket is null or storage_key is null
       or mime_type is null or size_bytes is null or is_active is null
  ) then
    raise exception 'Labour document rows contain NULL ownership or storage fields';
  end if;
  if exists (
    select 1 from public.labour_attendance_date_documents
    where is_active group by period_id, attendance_date having count(*) > 1
  ) then
    raise exception 'Duplicate active Labour document period/date rows exist';
  end if;
end $$;

create unique index if not exists labour_attendance_date_documents_active_uidx
  on public.labour_attendance_date_documents (period_id, attendance_date)
  where is_active = true;
create index if not exists labour_attendance_date_documents_scope_idx
  on public.labour_attendance_date_documents
    (organization_id, company_id, site_id, attendance_date, is_active);

alter table public.labour_attendance_date_documents enable row level security;
revoke all on table public.labour_attendance_date_documents from public, anon, authenticated;
grant all on table public.labour_attendance_date_documents to service_role;

commit;
