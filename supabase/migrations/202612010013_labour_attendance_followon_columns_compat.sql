begin;

-- Forward-only Labour follow-on compatibility.
-- Repairs only the columns confirmed missing by the ERP Clone Local catalog
-- result. No catalog, role, user, organization, assignment, or browser grant
-- writes are performed.

do $$
begin
  if to_regclass('public.labour_attendance_periods') is null
     or to_regclass('public.labour_attendance_submission_versions') is null
     or to_regclass('public.labour_attendance_submission_version_rows') is null
     or to_regclass('public.labour_attendance_date_documents') is null then
    raise exception 'Labour follow-on compatibility prerequisites are missing.';
  end if;
end $$;

alter table public.labour_attendance_date_documents
  add column if not exists organization_id uuid,
  add column if not exists period_id uuid,
  add column if not exists storage_bucket text,
  add column if not exists storage_key text;

alter table public.labour_attendance_submission_version_rows
  add column if not exists submission_version_id uuid,
  add column if not exists labour_worker_id uuid;

do $$
declare
  null_count bigint;
begin
  select count(*) into null_count
  from public.labour_attendance_date_documents
  where organization_id is null
     or period_id is null
     or storage_bucket is null
     or storage_key is null;
  if null_count <> 0 then
    raise exception 'Cannot harden labour_attendance_date_documents: % rows have NULL ownership or storage columns.', null_count;
  end if;

  select count(*) into null_count
  from public.labour_attendance_submission_version_rows
  where submission_version_id is null;
  if null_count <> 0 then
    raise exception 'Cannot harden labour_attendance_submission_version_rows: % rows have NULL submission_version_id.', null_count;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'labour_attendance_date_documents_organization_id_fkey'
      and conrelid = 'public.labour_attendance_date_documents'::regclass
  ) then
    alter table public.labour_attendance_date_documents
      add constraint labour_attendance_date_documents_organization_id_fkey
      foreign key (organization_id) references public.organizations(id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'labour_attendance_date_documents_period_id_fkey'
      and conrelid = 'public.labour_attendance_date_documents'::regclass
  ) then
    alter table public.labour_attendance_date_documents
      add constraint labour_attendance_date_documents_period_id_fkey
      foreign key (period_id) references public.labour_attendance_periods(id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'labour_attendance_submission_version_rows_submission_version_id_fkey'
      and conrelid = 'public.labour_attendance_submission_version_rows'::regclass
  ) then
    alter table public.labour_attendance_submission_version_rows
      add constraint labour_attendance_submission_version_rows_submission_version_id_fkey
      foreign key (submission_version_id) references public.labour_attendance_submission_versions(id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'labour_attendance_submission_version_rows_labour_worker_id_fkey'
      and conrelid = 'public.labour_attendance_submission_version_rows'::regclass
  ) then
    alter table public.labour_attendance_submission_version_rows
      add constraint labour_attendance_submission_version_rows_labour_worker_id_fkey
      foreign key (labour_worker_id) references public.labour_workers(id);
  end if;

  alter table public.labour_attendance_date_documents
    alter column organization_id set not null,
    alter column period_id set not null,
    alter column storage_bucket set not null,
    alter column storage_key set not null;
  alter table public.labour_attendance_submission_version_rows
    alter column submission_version_id set not null;
end $$;

create unique index if not exists labour_attendance_date_documents_active_uidx
  on public.labour_attendance_date_documents (period_id, attendance_date)
  where is_active = true;
create index if not exists labour_attendance_date_documents_scope_idx
  on public.labour_attendance_date_documents (organization_id, company_id, site_id, attendance_date, is_active);
create index if not exists labour_attendance_submission_version_rows_submission_idx
  on public.labour_attendance_submission_version_rows (submission_version_id);

alter table public.labour_attendance_date_documents enable row level security;
alter table public.labour_attendance_submission_version_rows enable row level security;
revoke all on table public.labour_attendance_date_documents, public.labour_attendance_submission_version_rows from public, anon, authenticated;
grant all on table public.labour_attendance_date_documents to service_role;
grant all on table public.labour_attendance_submission_version_rows to service_role;

commit;
