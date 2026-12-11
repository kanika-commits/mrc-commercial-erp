begin;

-- Clone-only Labour foundation compatibility migration.
-- This replaces the historical Labour DDL for the relations used by the
-- current routes. It intentionally omits catalog writes, role/user permission
-- seeding, browser grants, and organization assignments.

do $$
declare
  required_table text;
begin
  foreach required_table in array array[
    'organizations', 'companies', 'sites', 'profiles', 'hr_employees',
    'labour_workers', 'labour_deployments', 'labour_contractor_profiles',
    'labour_attendance_periods', 'labour_attendance_day_locks',
    'labour_attendance_import_batches', 'labour_attendance_import_rows',
    'manpower_work_orders'
  ] loop
    if to_regclass('public.' || required_table) is null then
      raise exception 'Labour compatibility prerequisite is missing: public.%', required_table;
    end if;
  end loop;
end $$;

create table if not exists public.labour_site_ins (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  contractor_profile_id uuid not null references public.labour_contractor_profiles(id) on delete restrict,
  labour_worker_id uuid not null references public.labour_workers(id) on delete cascade,
  deployment_id uuid not null references public.labour_deployments(id) on delete restrict,
  site_in_date date not null,
  site_in_time time not null,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  marked_by uuid,
  marked_by_name text,
  marked_by_email text,
  marked_at timestamptz not null default now(),
  corrected_from_time time,
  corrected_to_time time,
  correction_reason text,
  corrected_by uuid,
  corrected_by_name text,
  corrected_by_email text,
  corrected_at timestamptz,
  originating_attendance_system text,
  created_by uuid,
  created_by_name text,
  created_by_email text,
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.labour_attendance (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  contractor_profile_id uuid references public.labour_contractor_profiles(id),
  labour_worker_id uuid not null references public.labour_workers(id) on delete cascade,
  deployment_id uuid not null references public.labour_deployments(id),
  period_id uuid references public.labour_attendance_periods(id),
  attendance_date date not null,
  status text not null check (status in ('present', 'absent', 'half_day', 'weekly_off', 'holiday', 'leave', 'not_deployed')),
  overtime_minutes integer not null default 0 check (overtime_minutes >= 0),
  remarks text,
  source text not null default 'manual' check (source in ('manual', 'system', 'import')),
  backdated_reason text,
  start_time time,
  end_time time,
  first_half_present boolean,
  second_half_present boolean,
  override_reason text,
  proposed_overtime_minutes integer not null default 0 check (proposed_overtime_minutes >= 0),
  approved_overtime_minutes integer check (approved_overtime_minutes is null or approved_overtime_minutes >= 0),
  bonus_minutes integer,
  commercial_model text not null default 'contract_basis',
  manpower_work_order_id uuid references public.manpower_work_orders(id) on delete set null,
  site_in_id uuid references public.labour_site_ins(id) on delete set null,
  import_batch_id uuid references public.labour_attendance_import_batches(id) on delete set null,
  import_row_id uuid references public.labour_attendance_import_rows(id) on delete set null,
  attendance_system text,
  changed_reason text,
  created_by uuid,
  created_by_name text,
  created_by_email text,
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint labour_attendance_period_worker_date_uidx unique (period_id, labour_worker_id, attendance_date)
);

alter table public.labour_attendance_import_rows
  add column if not exists imported_attendance_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'labour_attendance_import_rows_attendance_fk'
      and conrelid = 'public.labour_attendance_import_rows'::regclass
  ) then
    alter table public.labour_attendance_import_rows
      add constraint labour_attendance_import_rows_attendance_fk
      foreign key (imported_attendance_id)
      references public.labour_attendance(id)
      on delete set null;
  end if;
end $$;

create table if not exists public.labour_site_in_engineer_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  site_in_date date not null,
  contractor_profile_id uuid not null references public.labour_contractor_profiles(id),
  labour_worker_id uuid not null references public.labour_workers(id),
  deployment_id uuid not null references public.labour_deployments(id),
  site_in_id uuid not null references public.labour_site_ins(id),
  engineer_employee_id uuid not null references public.hr_employees(id),
  engineer_user_id uuid references public.profiles(id),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  assigned_by uuid,
  assigned_by_name text,
  assigned_by_email text,
  assigned_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  updated_at timestamptz not null default now()
);

create table if not exists public.labour_daily_submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  work_date date not null,
  contractor_profile_id uuid not null references public.labour_contractor_profiles(id),
  engineer_employee_id uuid references public.hr_employees(id) on delete restrict,
  engineer_user_id uuid references public.profiles(id) on delete set null,
  status text not null default 'draft' check (status in ('draft', 'pending_pm_approval', 'sent_back_by_pm', 'pending_ho_approval', 'sent_back_by_ho', 'final_approved', 'cancelled')),
  submission_version integer not null default 0 check (submission_version >= 0),
  submitted_by uuid,
  submitted_by_name text,
  submitted_by_email text,
  submitted_at timestamptz,
  pm_reviewer_id uuid,
  pm_approved_by uuid,
  pm_approved_by_name text,
  pm_approved_by_email text,
  pm_approved_at timestamptz,
  pm_remarks text,
  pm_sent_back_by uuid,
  pm_sent_back_by_name text,
  pm_sent_back_by_email text,
  pm_sent_back_at timestamptz,
  pm_send_back_reason text,
  ho_reviewer_id uuid,
  ho_approved_by uuid,
  ho_approved_by_name text,
  ho_approved_by_email text,
  ho_approved_at timestamptz,
  ho_remarks text,
  ho_sent_back_by uuid,
  ho_sent_back_by_name text,
  ho_sent_back_by_email text,
  ho_sent_back_at timestamptz,
  ho_send_back_reason text,
  final_approved_at timestamptz,
  last_transition text,
  last_transition_at timestamptz,
  snapshot jsonb not null default '{}'::jsonb,
  originating_attendance_system text,
  approval_workflow_version integer,
  approval_workflow_snapshot jsonb not null default '{}'::jsonb,
  current_approval_layer integer,
  corrected_after_lock boolean not null default false,
  created_by uuid,
  created_by_name text,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  updated_at timestamptz not null default now()
);

create table if not exists public.labour_daily_submission_events (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.labour_daily_submissions(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  contractor_profile_id uuid not null references public.labour_contractor_profiles(id),
  engineer_employee_id uuid references public.hr_employees(id),
  engineer_user_id uuid references public.profiles(id),
  work_date date not null,
  submission_version integer not null,
  action text not null,
  previous_status text,
  new_status text not null,
  reason text,
  remarks text,
  snapshot jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_by_name text,
  created_by_email text,
  created_at timestamptz not null default now()
);

create table if not exists public.labour_daily_work_engineer_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  work_date date not null,
  contractor_profile_id uuid not null references public.labour_contractor_profiles(id),
  engineer_user_id uuid not null references public.profiles(id),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  assigned_by uuid,
  assigned_by_name text,
  assigned_by_email text,
  assigned_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  updated_at timestamptz not null default now()
);

create table if not exists public.labour_organization_configurations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  ho_hr_employee_id uuid references public.hr_employees(id),
  ho_hr_user_id uuid references public.profiles(id),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid,
  created_by_name text,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  updated_at timestamptz not null default now(),
  constraint labour_organization_configurations_unique_org unique (organization_id)
);

create table if not exists public.labour_site_configurations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  site_hr_user_id uuid references public.profiles(id),
  pm_user_id uuid references public.profiles(id),
  attendance_lock_hours integer not null default 5 check (attendance_lock_hours between 0 and 168),
  attendance_system text check (attendance_system is null or attendance_system in ('standard', 'site_in_engineer')),
  approval_layer_count integer not null default 2 check (approval_layer_count between 1 and 5),
  approval_workflow_version integer not null default 1 check (approval_workflow_version >= 1),
  post_lock_correction_enabled boolean not null default true,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid,
  created_by_name text,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  updated_at timestamptz not null default now(),
  constraint labour_site_configurations_unique_scope unique (organization_id, company_id, site_id)
);

create table if not exists public.labour_site_override_authorities (
  id uuid primary key default gen_random_uuid(),
  configuration_id uuid references public.labour_site_configurations(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  user_id uuid not null references public.profiles(id),
  status text not null default 'active' check (status in ('active', 'cancelled')),
  assigned_by uuid,
  assigned_by_name text,
  assigned_by_email text,
  assigned_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  updated_at timestamptz not null default now()
);

create table if not exists public.labour_site_approval_layers (
  id uuid primary key default gen_random_uuid(),
  configuration_id uuid not null references public.labour_site_configurations(id) on delete cascade,
  organization_id uuid not null references public.organizations(id),
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  workflow_version integer not null check (workflow_version >= 1),
  layer_sequence integer not null check (layer_sequence between 1 and 5),
  stage_name text not null,
  approver_user_id uuid not null references public.profiles(id),
  approver_employee_id uuid references public.hr_employees(id),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid,
  created_by_name text,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  updated_at timestamptz not null default now()
);

create table if not exists public.labour_site_configuration_events (
  id uuid primary key default gen_random_uuid(),
  configuration_id uuid references public.labour_site_configurations(id) on delete set null,
  organization_id uuid not null references public.organizations(id),
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  event_type text not null,
  previous_values jsonb,
  new_values jsonb not null default '{}'::jsonb,
  created_by uuid,
  created_by_name text,
  created_by_email text,
  created_at timestamptz not null default now()
);

create unique index if not exists labour_attendance_scope_uidx
  on public.labour_attendance (organization_id, company_id, site_id, period_id, labour_worker_id, attendance_date);
create index if not exists labour_attendance_scope_date_idx
  on public.labour_attendance (organization_id, company_id, site_id, attendance_date);
create unique index if not exists labour_site_ins_worker_date_active_uidx
  on public.labour_site_ins (organization_id, labour_worker_id, site_in_date)
  where status = 'active';
create index if not exists labour_site_ins_scope_date_idx
  on public.labour_site_ins (organization_id, company_id, site_id, site_in_date, status);
create unique index if not exists labour_site_in_engineer_assignments_worker_uidx
  on public.labour_site_in_engineer_assignments (organization_id, company_id, site_id, site_in_date, labour_worker_id)
  where status = 'active';
create index if not exists labour_site_in_engineer_assignments_scope_idx
  on public.labour_site_in_engineer_assignments (organization_id, company_id, site_id, site_in_date, contractor_profile_id, status);
create unique index if not exists labour_daily_submissions_engineer_scope_uidx
  on public.labour_daily_submissions (organization_id, company_id, site_id, work_date, contractor_profile_id, coalesce(engineer_employee_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status <> 'cancelled';
create index if not exists labour_daily_submissions_queue_idx
  on public.labour_daily_submissions (organization_id, company_id, site_id, work_date, engineer_employee_id, contractor_profile_id, status);
create index if not exists labour_daily_submission_events_submission_idx
  on public.labour_daily_submission_events (submission_id, submission_version, created_at desc);
create index if not exists labour_daily_work_engineer_assignments_scope_idx
  on public.labour_daily_work_engineer_assignments (organization_id, company_id, site_id, work_date, contractor_profile_id, status);
create unique index if not exists labour_site_configurations_scope_uidx
  on public.labour_site_configurations (organization_id, company_id, site_id);
create index if not exists labour_site_override_authorities_scope_idx
  on public.labour_site_override_authorities (organization_id, company_id, site_id, status);
create unique index if not exists labour_organization_configurations_org_uidx
  on public.labour_organization_configurations (organization_id);
create unique index if not exists labour_site_approval_layers_sequence_uidx
  on public.labour_site_approval_layers (configuration_id, workflow_version, layer_sequence)
  where status = 'active';
create index if not exists labour_site_approval_layers_scope_idx
  on public.labour_site_approval_layers (organization_id, company_id, site_id, workflow_version, status);
create index if not exists labour_site_configuration_events_scope_idx
  on public.labour_site_configuration_events (organization_id, company_id, site_id, created_at desc);

do $$
declare
  relation_name text;
begin
  foreach relation_name in array array[
    'labour_attendance', 'labour_site_ins',
    'labour_site_in_engineer_assignments', 'labour_daily_submissions',
    'labour_daily_submission_events', 'labour_daily_work_engineer_assignments',
    'labour_organization_configurations', 'labour_site_configurations',
    'labour_site_override_authorities', 'labour_site_approval_layers',
    'labour_site_configuration_events'
  ] loop
    execute format('alter table public.%I enable row level security', relation_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', relation_name);
    execute format('grant all on table public.%I to service_role', relation_name);
  end loop;
end $$;

commit;
