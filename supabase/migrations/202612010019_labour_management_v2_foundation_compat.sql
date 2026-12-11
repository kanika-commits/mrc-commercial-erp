-- Clone-only compatibility foundation for the Labour Management V2 tables.
-- Replaces the unsafe historical 202607250001 seed/RPC migration:
-- no catalog writes, permission seeding, assignments, or transfer RPC replacement.

begin;

create extension if not exists pgcrypto;

do $$
declare
  required_table text;
begin
  foreach required_table in array array[
    'organizations', 'companies', 'sites', 'labour_workers',
    'labour_deployments', 'labour_trades', 'labour_attendance',
    'labour_contractor_profiles', 'work_orders'
  ] loop
    if to_regclass('public.' || required_table) is null then
      raise exception 'Labour Management V2 prerequisite is missing: public.%', required_table;
    end if;
  end loop;
end;
$$;

alter table public.labour_workers add column if not exists aadhaar_status text not null default 'pending';
alter table public.labour_workers add column if not exists photo_status text not null default 'pending';
alter table public.labour_deployments add column if not exists manpower_work_order_id uuid;
alter table public.labour_deployments add column if not exists commercial_model text not null default 'contract_basis';
alter table public.labour_deployments add column if not exists transfer_reason text;
alter table public.labour_attendance add column if not exists start_time time;
alter table public.labour_attendance add column if not exists end_time time;
alter table public.labour_attendance add column if not exists proposed_overtime_minutes integer not null default 0;
alter table public.labour_attendance add column if not exists approved_overtime_minutes integer;
alter table public.labour_attendance add column if not exists commercial_model text not null default 'contract_basis';
alter table public.labour_attendance add column if not exists manpower_work_order_id uuid;

create table if not exists public.manpower_work_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  contractor_profile_id uuid not null references public.labour_contractor_profiles(id) on delete restrict,
  manpower_wo_number text not null,
  title text not null,
  scope text,
  commercial_work_order_id uuid references public.work_orders(id) on delete set null,
  engagement_type text not null default 'daily_wage' check (engagement_type in ('daily_wage', 'direct_labour')),
  effective_from date not null,
  effective_to date,
  shift_start_time time,
  shift_end_time time,
  standard_break_minutes integer check (standard_break_minutes is null or standard_break_minutes >= 0),
  overtime_basis text not null default 'hourly' check (overtime_basis in ('hourly', 'fixed_per_hour', 'category_rate')),
  contractor_profit_type text not null default 'none' check (contractor_profit_type in ('none', 'percentage', 'fixed_per_labour_day')),
  contractor_profit_value numeric(14,2) not null default 0 check (contractor_profit_value >= 0),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved', 'suspended', 'completed', 'cancelled')),
  submitted_by uuid, submitted_by_name text, submitted_by_email text, submitted_at timestamptz,
  approved_by uuid, approved_by_name text, approved_by_email text, approved_at timestamptz, approval_reason text,
  rejected_by uuid, rejected_by_name text, rejected_by_email text, rejected_at timestamptz, rejection_reason text,
  notes text, created_by uuid, created_by_name text, created_by_email text,
  updated_by uuid, updated_by_name text, updated_by_email text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from),
  constraint manpower_work_orders_org_number_unique unique (organization_id, manpower_wo_number)
);

create table if not exists public.manpower_work_order_rates (
  id uuid primary key default gen_random_uuid(),
  manpower_work_order_id uuid not null references public.manpower_work_orders(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  contractor_profile_id uuid not null references public.labour_contractor_profiles(id) on delete restrict,
  labour_trade_id uuid not null references public.labour_trades(id) on delete restrict,
  daily_rate numeric(14,2) not null check (daily_rate >= 0),
  overtime_rate numeric(14,2) check (overtime_rate is null or overtime_rate >= 0),
  contractor_profit_override numeric(14,2) check (contractor_profit_override is null or contractor_profit_override >= 0),
  effective_from date not null, effective_to date,
  status text not null default 'active' check (status in ('active', 'ended', 'cancelled')),
  revision_number integer not null default 1, reason text,
  created_by uuid, created_by_name text, created_by_email text,
  updated_by uuid, updated_by_name text, updated_by_email text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create table if not exists public.labour_worker_rate_overrides (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  labour_worker_id uuid not null references public.labour_workers(id) on delete cascade,
  deployment_id uuid references public.labour_deployments(id) on delete set null,
  manpower_work_order_id uuid references public.manpower_work_orders(id) on delete cascade,
  labour_trade_id uuid references public.labour_trades(id),
  daily_rate numeric(14,2) not null check (daily_rate >= 0),
  overtime_rate numeric(14,2) check (overtime_rate is null or overtime_rate >= 0),
  effective_from date not null, effective_to date,
  status text not null default 'active' check (status in ('active', 'ended', 'cancelled')),
  reason text not null,
  created_by uuid, created_by_name text, created_by_email text,
  updated_by uuid, updated_by_name text, updated_by_email text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create table if not exists public.labour_site_attendance_policies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  timezone text not null default 'Asia/Kolkata', shift_start_time time, shift_end_time time,
  attendance_entry_cutoff time, normal_work_photo_cutoff time, overtime_submission_cutoff time,
  overtime_approval_cutoff time, auto_lock_time time,
  backdated_window_days integer not null default 0 check (backdated_window_days >= 0),
  max_daily_ot_minutes integer check (max_daily_ot_minutes is null or max_daily_ot_minutes >= 0),
  max_monthly_ot_minutes integer check (max_monthly_ot_minutes is null or max_monthly_ot_minutes >= 0),
  ot_rounding_minutes integer check (ot_rounding_minutes is null or ot_rounding_minutes >= 0),
  minimum_ot_minutes integer check (minimum_ot_minutes is null or minimum_ot_minutes >= 0),
  require_normal_work_photo boolean not null default false,
  require_ot_start_photo boolean not null default false,
  require_ot_end_photo boolean not null default false,
  allow_self_approval boolean not null default false,
  status text not null default 'active' check (status in ('active', 'inactive', 'ended')),
  effective_from date not null default current_date, effective_to date,
  created_by uuid, created_by_name text, created_by_email text,
  updated_by uuid, updated_by_name text, updated_by_email text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create table if not exists public.labour_attendance_unlock_windows (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  contractor_profile_id uuid references public.labour_contractor_profiles(id),
  attendance_date date not null, opened_by uuid, opened_by_name text, opened_by_email text,
  reason text not null, opens_at timestamptz not null default now(), expires_at timestamptz not null,
  closed_at timestamptz, status text not null default 'open' check (status in ('open', 'closed', 'expired')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.labour_work_groups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null references public.companies(id), site_id uuid not null references public.sites(id),
  work_date date not null, contractor_profile_id uuid references public.labour_contractor_profiles(id),
  commercial_work_order_id uuid references public.work_orders(id), manpower_work_order_id uuid references public.manpower_work_orders(id),
  commercial_model text not null check (commercial_model in ('contract_basis', 'daily_wage')),
  crew_code text, crew_name text not null, supervisor_user_id uuid,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'verified', 'approved', 'locked')),
  created_by uuid, created_by_name text, created_by_email text,
  updated_by uuid, updated_by_name text, updated_by_email text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.labour_work_group_members (
  id uuid primary key default gen_random_uuid(),
  work_group_id uuid not null references public.labour_work_groups(id) on delete cascade,
  labour_worker_id uuid not null references public.labour_workers(id),
  attendance_id uuid references public.labour_attendance(id), deployment_id uuid references public.labour_deployments(id),
  joined_from time, joined_to time, role_snapshot text, category_snapshot text,
  created_by uuid, created_by_name text, created_by_email text, created_at timestamptz not null default now(),
  unique (work_group_id, labour_worker_id)
);

create table if not exists public.labour_daily_work_logs (
  id uuid primary key default gen_random_uuid(), work_group_id uuid references public.labour_work_groups(id) on delete set null,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null references public.companies(id), site_id uuid not null references public.sites(id), work_date date not null,
  contractor_profile_id uuid references public.labour_contractor_profiles(id), commercial_work_order_id uuid references public.work_orders(id),
  manpower_work_order_id uuid references public.manpower_work_orders(id), commercial_model text not null check (commercial_model in ('contract_basis', 'daily_wage')),
  work_type text not null check (work_type in ('productive', 'non_productive')), activity text not null, location_zone text,
  start_time time, end_time time, unit text, quantity numeric(14,3), remarks text, non_productive_reason text,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'verified', 'approved', 'rejected', 'locked')),
  submitted_by uuid, submitted_by_name text, submitted_by_email text, submitted_at timestamptz,
  verified_by uuid, verified_by_name text, verified_by_email text, verified_at timestamptz,
  approved_by uuid, approved_by_name text, approved_by_email text, approved_at timestamptz, transition_reason text,
  created_by uuid, created_by_name text, created_by_email text, updated_by uuid, updated_by_name text, updated_by_email text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table if not exists public.labour_photo_evidence (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid references public.companies(id), site_id uuid references public.sites(id), work_date date, evidence_date date,
  reference_type text not null, reference_id uuid not null, work_group_id uuid references public.labour_work_groups(id) on delete set null,
  work_log_id uuid references public.labour_daily_work_logs(id) on delete set null, overtime_request_id uuid, photo_type text not null,
  server_received_at timestamptz not null default now(), storage_provider text not null default 'supabase', storage_bucket text not null,
  storage_key text not null, original_file_name text not null, mime_type text, size_bytes bigint, checksum text, version integer not null default 1,
  is_active boolean not null default true, replaced_by_photo_id uuid references public.labour_photo_evidence(id) on delete set null,
  remarks text, replacement_reason text, uploaded_by uuid, uploaded_by_name text, uploaded_by_email text, created_at timestamptz not null default now()
);

create table if not exists public.labour_overtime_requests (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null references public.companies(id), site_id uuid not null references public.sites(id),
  attendance_id uuid not null references public.labour_attendance(id) on delete cascade, labour_worker_id uuid not null references public.labour_workers(id),
  work_group_id uuid references public.labour_work_groups(id), work_log_id uuid references public.labour_daily_work_logs(id),
  proposed_start time, proposed_end time, proposed_minutes integer not null default 0 check (proposed_minutes >= 0),
  approved_minutes integer check (approved_minutes is null or approved_minutes >= 0), reason text not null,
  status text not null default 'draft' check (status in ('draft', 'submitted', 'verified', 'approved', 'rejected', 'locked')),
  verified_by uuid, verified_by_name text, verified_by_email text, verified_at timestamptz,
  approved_by uuid, approved_by_name text, approved_by_email text, approved_at timestamptz, transition_reason text,
  created_by uuid, created_by_name text, created_by_email text, updated_by uuid, updated_by_name text, updated_by_email text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'labour_deployments_manpower_wo_fk' and conrelid = 'public.labour_deployments'::regclass) then
    alter table public.labour_deployments add constraint labour_deployments_manpower_wo_fk foreign key (manpower_work_order_id) references public.manpower_work_orders(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'labour_attendance_manpower_wo_fk' and conrelid = 'public.labour_attendance'::regclass) then
    alter table public.labour_attendance add constraint labour_attendance_manpower_wo_fk foreign key (manpower_work_order_id) references public.manpower_work_orders(id) on delete set null;
  end if;
end;
$$;

create unique index if not exists manpower_work_order_rates_open_uidx on public.manpower_work_order_rates (manpower_work_order_id, labour_trade_id) where effective_to is null and status = 'active';
create unique index if not exists labour_worker_rate_overrides_open_uidx on public.labour_worker_rate_overrides (labour_worker_id, manpower_work_order_id, labour_trade_id) where effective_to is null and status = 'active';
create unique index if not exists labour_site_attendance_policies_open_uidx on public.labour_site_attendance_policies (organization_id, company_id, site_id) where effective_to is null and status = 'active';
create index if not exists manpower_work_orders_scope_status_idx on public.manpower_work_orders (organization_id, company_id, site_id, status);
create index if not exists manpower_work_order_rates_effective_idx on public.manpower_work_order_rates (manpower_work_order_id, labour_trade_id, effective_from, effective_to, status);
create index if not exists labour_deployments_mwo_idx on public.labour_deployments (manpower_work_order_id, commercial_model, effective_from, effective_to, status);
create index if not exists labour_work_groups_scope_date_idx on public.labour_work_groups (organization_id, company_id, site_id, work_date, status);
create index if not exists labour_work_logs_scope_date_idx on public.labour_daily_work_logs (organization_id, company_id, site_id, work_date, status);
create index if not exists labour_overtime_scope_status_idx on public.labour_overtime_requests (organization_id, company_id, site_id, status);
create index if not exists labour_photo_evidence_reference_idx on public.labour_photo_evidence (reference_type, reference_id, is_active);

do $$
declare relation_name text;
begin
  foreach relation_name in array array['manpower_work_orders','manpower_work_order_rates','labour_worker_rate_overrides','labour_site_attendance_policies','labour_attendance_unlock_windows','labour_work_groups','labour_work_group_members','labour_daily_work_logs','labour_photo_evidence','labour_overtime_requests'] loop
    execute format('alter table public.%I enable row level security', relation_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', relation_name);
    execute format('grant all on table public.%I to service_role', relation_name);
  end loop;
end;
$$;

commit;
