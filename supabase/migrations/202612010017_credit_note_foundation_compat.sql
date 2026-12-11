begin;

-- Clone-only replacement for 202610140001_create_credit_notes.sql.
-- Uses the existing server routes' contract and shared Debit Notes Drive
-- destination. No catalog, permission, entitlement, or assignment writes.

create extension if not exists pgcrypto;

do $$
declare required_table text;
begin
  foreach required_table in array array[
    'organizations', 'work_orders', 'vendors', 'ra_bills'
  ] loop
    if to_regclass('public.' || required_table) is null then
      raise exception 'Credit Note prerequisite is missing: public.%', required_table;
    end if;
  end loop;

  if to_regclass('storage.buckets') is null then
    raise exception 'Supabase Storage prerequisite storage.buckets is missing';
  end if;
end $$;

create table if not exists public.credit_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  work_order_id uuid not null,
  ra_bill_id uuid,
  vendor_id uuid not null,
  credit_note_number text not null,
  credit_note_date date,
  credit_note_type text,
  reason text,
  gross_amount numeric not null default 0,
  gst_amount numeric not null default 0,
  total_amount numeric not null default 0,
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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  drive_filing_status text not null default 'not_started',
  drive_filing_error text,
  unique (organization_id, credit_note_number)
);

create table if not exists public.credit_note_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  credit_note_id uuid not null,
  file_name text,
  file_url text,
  uploaded_at timestamptz not null default now()
);

create table if not exists public.credit_note_rejections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  credit_note_id uuid not null,
  rejected_by_name text,
  rejected_by_email text,
  rejection_reason text not null,
  rejected_at timestamptz not null default now()
);

create table if not exists public.credit_note_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  credit_note_id uuid,
  credit_note_number text,
  action text not null,
  reason text,
  actor_id uuid,
  actor_email text,
  prior_status text,
  new_status text,
  created_at timestamptz not null default now()
);

do $$
begin
  if exists (
    select 1 from public.credit_notes
    where organization_id is null or work_order_id is null or vendor_id is null
  ) then
    raise exception 'Credit Note rows contain NULL ownership or parent references';
  end if;

  if exists (
    select 1 from public.credit_notes
    group by organization_id, credit_note_number
    having count(*) > 1
  ) then
    raise exception 'Duplicate organization-scoped Credit Note numbers exist';
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.credit_notes'::regclass
      and conname = 'credit_notes_id_organization_key'
  ) then
    alter table public.credit_notes
      add constraint credit_notes_id_organization_key unique (id, organization_id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.credit_notes'::regclass
      and conname = 'credit_notes_work_order_organization_fk'
  ) then
    alter table public.credit_notes
      add constraint credit_notes_work_order_organization_fk
      foreign key (work_order_id, organization_id)
      references public.work_orders(id, organization_id)
      on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.credit_notes'::regclass
      and conname = 'credit_notes_vendor_organization_fk'
  ) then
    alter table public.credit_notes
      add constraint credit_notes_vendor_organization_fk
      foreign key (vendor_id, organization_id)
      references public.vendors(id, organization_id)
      on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.credit_notes'::regclass
      and conname = 'credit_notes_ra_bill_organization_fk'
  ) then
    alter table public.credit_notes
      add constraint credit_notes_ra_bill_organization_fk
      foreign key (ra_bill_id, organization_id)
      references public.ra_bills(id, organization_id)
      on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.credit_note_documents'::regclass
      and conname = 'credit_note_documents_note_organization_fk'
  ) then
    alter table public.credit_note_documents
      add constraint credit_note_documents_note_organization_fk
      foreign key (credit_note_id, organization_id)
      references public.credit_notes(id, organization_id)
      on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.credit_note_rejections'::regclass
      and conname = 'credit_note_rejections_note_organization_fk'
  ) then
    alter table public.credit_note_rejections
      add constraint credit_note_rejections_note_organization_fk
      foreign key (credit_note_id, organization_id)
      references public.credit_notes(id, organization_id)
      on delete cascade;
  end if;
end $$;

create unique index if not exists credit_notes_org_number_uidx
  on public.credit_notes (organization_id, credit_note_number);
create index if not exists credit_notes_org_work_order_idx
  on public.credit_notes (organization_id, work_order_id);
create index if not exists credit_notes_org_vendor_idx
  on public.credit_notes (organization_id, vendor_id);
create index if not exists credit_notes_org_approval_idx
  on public.credit_notes (organization_id, approval_status);
create index if not exists credit_note_documents_org_note_idx
  on public.credit_note_documents (organization_id, credit_note_id);
create index if not exists credit_note_rejections_org_note_idx
  on public.credit_note_rejections (organization_id, credit_note_id);
create index if not exists credit_note_audit_org_note_idx
  on public.credit_note_audit (organization_id, credit_note_id);

alter table public.credit_notes enable row level security;
alter table public.credit_note_documents enable row level security;
alter table public.credit_note_rejections enable row level security;
alter table public.credit_note_audit enable row level security;

revoke all on table public.credit_notes, public.credit_note_documents,
  public.credit_note_rejections, public.credit_note_audit
  from public, anon, authenticated;
grant all on table public.credit_notes, public.credit_note_documents,
  public.credit_note_rejections, public.credit_note_audit
  to service_role;

insert into storage.buckets (id, name, public)
values ('credit-note-documents', 'credit-note-documents', false)
on conflict (id) do nothing;

commit;
