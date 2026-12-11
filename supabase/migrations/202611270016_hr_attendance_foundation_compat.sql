begin;

do $$
declare
  required_table text;
begin
  foreach required_table in array array['organizations','companies','sites','profiles','hr_employees'] loop
    if to_regclass(format('public.%I', required_table)) is null then raise exception 'HR attendance compatibility requires public.% to exist first.', required_table; end if;
  end loop;
end $$;

create table if not exists public.employee_attendance_periods (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete restrict,
  company_id uuid not null references public.companies(id) on delete restrict, site_id uuid not null references public.sites(id) on delete restrict,
  period_month date not null, status text not null default 'draft', submitted_by uuid, submitted_by_name text, submitted_by_email text, submitted_at timestamptz,
  finalized_by uuid, finalized_by_name text, finalized_by_email text, finalized_at timestamptz, reopened_by uuid, reopened_by_name text, reopened_by_email text, reopened_at timestamptz,
  reopen_reason text, send_back_reason text, summary jsonb not null default '{}'::jsonb, created_by uuid, created_by_name text, created_by_email text, created_at timestamptz not null default now(),
  updated_by uuid, updated_by_name text, updated_by_email text, updated_at timestamptz not null default now(), approval_workflow_version integer, approval_workflow_snapshot jsonb not null default '{}'::jsonb, current_approval_level integer, corrected_after_lock boolean not null default false,
  constraint employee_attendance_periods_status_check check (status in ('draft','submitted','level_1_approved','level_2_approved','finalized','reopened','cancelled')),
  constraint employee_attendance_periods_month_start_check check (period_month = date_trunc('month', period_month)::date),
  constraint employee_attendance_periods_unique_scope_month unique (organization_id, company_id, site_id, period_month)
);
create table if not exists public.employee_attendance_day_locks (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete restrict, company_id uuid not null references public.companies(id) on delete restrict, site_id uuid not null references public.sites(id) on delete restrict, attendance_date date not null, is_locked boolean not null default true, locked_by uuid, locked_by_name text, locked_by_email text, locked_at timestamptz, unlocked_by uuid, unlocked_by_name text, unlocked_by_email text, unlocked_at timestamptz, unlock_reason text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), constraint employee_attendance_day_locks_unique_scope_date unique (organization_id, company_id, site_id, attendance_date)
);
create table if not exists public.employee_attendance (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete restrict, company_id uuid not null references public.companies(id) on delete restrict, site_id uuid not null references public.sites(id) on delete restrict, employee_id uuid not null references public.hr_employees(id) on delete restrict, period_id uuid not null references public.employee_attendance_periods(id) on delete restrict, attendance_date date not null, status text not null, check_in time, check_out time, worked_minutes integer, overtime_minutes integer, remarks text, source text not null default 'manual', backdated_reason text, created_by uuid, created_by_name text, created_by_email text, created_at timestamptz not null default now(), updated_by uuid, updated_by_name text, updated_by_email text, updated_at timestamptz not null default now(), constraint employee_attendance_status_check check (status in ('present','absent','half_day','paid_leave','unpaid_leave','weekly_off','holiday','work_from_home','on_duty')), constraint employee_attendance_source_check check (source in ('manual','system','import')), constraint employee_attendance_unique_employee_date unique (employee_id, attendance_date)
);
create index if not exists employee_attendance_scope_date_idx on public.employee_attendance (organization_id, company_id, site_id, attendance_date);
create index if not exists employee_attendance_period_employee_idx on public.employee_attendance (period_id, employee_id);
create index if not exists employee_attendance_period_status_idx on public.employee_attendance_periods (organization_id, company_id, site_id, period_month, status);

create table if not exists public.employee_attendance_policies (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete restrict, company_id uuid references public.companies(id) on delete restrict, site_id uuid not null references public.sites(id) on delete restrict, attendance_method text not null default 'manual_hr_entry', approval_workflow_code text not null default 'employee_attendance_period_approval', attendance_lock_rule text not null default 'finalized_period', status text not null default 'active', created_by uuid references public.profiles(id) on delete set null, created_by_name text, created_by_email text, created_at timestamptz not null default now(), updated_by uuid references public.profiles(id) on delete set null, updated_by_name text, updated_by_email text, updated_at timestamptz not null default now(), standard_working_hours integer not null default 8, approval_level_count integer not null default 1, approval_workflow_version integer not null default 1, lock_after_hours integer not null default 5, post_lock_edit_enabled boolean not null default true,
  constraint employee_attendance_policies_method_check check (attendance_method in ('manual_hr_entry')), constraint employee_attendance_policies_status_check check (status in ('active','inactive','deleted')), constraint employee_attendance_policies_standard_working_hours_check check (standard_working_hours = 8), constraint employee_attendance_policies_approval_level_count_check check (approval_level_count between 0 and 3), constraint employee_attendance_policies_lock_after_hours_check check (lock_after_hours between 0 and 168)
);
create unique index if not exists employee_attendance_policies_site_scope_uidx on public.employee_attendance_policies (organization_id, site_id) where status <> 'deleted';
create index if not exists employee_attendance_policies_site_scope_idx on public.employee_attendance_policies (organization_id, site_id, status);

create table if not exists public.employee_attendance_policy_layers (
  id uuid primary key default gen_random_uuid(), policy_id uuid not null references public.employee_attendance_policies(id) on delete cascade, organization_id uuid not null references public.organizations(id) on delete restrict, company_id uuid references public.companies(id) on delete restrict, site_id uuid not null references public.sites(id) on delete restrict, workflow_version integer not null check (workflow_version >= 1), level_sequence integer not null check (level_sequence between 1 and 3), stage_name text not null, approver_user_id uuid not null references public.profiles(id) on delete restrict, approver_employee_id uuid references public.hr_employees(id) on delete set null, status text not null default 'active' check (status in ('active','inactive')), created_by uuid references public.profiles(id) on delete set null, created_by_name text, created_by_email text, created_at timestamptz not null default now(), updated_by uuid references public.profiles(id) on delete set null, updated_by_name text, updated_by_email text, updated_at timestamptz not null default now()
);
create unique index if not exists employee_attendance_policy_layers_sequence_uidx on public.employee_attendance_policy_layers (policy_id, workflow_version, level_sequence) where status='active';
create index if not exists employee_attendance_policy_layers_scope_idx on public.employee_attendance_policy_layers (organization_id, company_id, site_id, workflow_version, status);
create index if not exists employee_attendance_policy_layers_approver_idx on public.employee_attendance_policy_layers (approver_user_id, status, site_id);

create table if not exists public.employee_attendance_post_lock_editors (
  id uuid primary key default gen_random_uuid(), policy_id uuid not null references public.employee_attendance_policies(id) on delete cascade, organization_id uuid not null references public.organizations(id) on delete restrict, company_id uuid references public.companies(id) on delete restrict, site_id uuid not null references public.sites(id) on delete restrict, role_code text, user_id uuid references public.profiles(id) on delete cascade, status text not null default 'active' check (status in ('active','cancelled')), assigned_by uuid references public.profiles(id) on delete set null, assigned_by_name text, assigned_by_email text, assigned_at timestamptz not null default now(), updated_by uuid references public.profiles(id) on delete set null, updated_by_name text, updated_by_email text, updated_at timestamptz not null default now(), constraint employee_attendance_post_lock_editor_target_check check ((role_code is not null and user_id is null) or (role_code is null and user_id is not null))
);
create unique index if not exists employee_attendance_post_lock_editors_role_uidx on public.employee_attendance_post_lock_editors (policy_id, role_code) where status='active' and role_code is not null;
create unique index if not exists employee_attendance_post_lock_editors_user_uidx on public.employee_attendance_post_lock_editors (policy_id, user_id) where status='active' and user_id is not null;

create table if not exists public.employee_attendance_daily_submissions (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete restrict, company_id uuid not null references public.companies(id) on delete restrict, site_id uuid not null references public.sites(id) on delete restrict, period_id uuid not null references public.employee_attendance_periods(id) on delete restrict, attendance_date date not null, status text not null default 'draft', submitted_by uuid references public.profiles(id) on delete set null, submitted_by_name text, submitted_by_email text, submitted_at timestamptz, approved_by uuid references public.profiles(id) on delete set null, approved_by_name text, approved_by_email text, approved_at timestamptz, reopened_by uuid references public.profiles(id) on delete set null, reopened_by_name text, reopened_by_email text, reopened_at timestamptz, reopen_reason text, created_by uuid references public.profiles(id) on delete set null, created_by_name text, created_by_email text, created_at timestamptz not null default now(), updated_by uuid references public.profiles(id) on delete set null, updated_by_name text, updated_by_email text, updated_at timestamptz not null default now(), constraint employee_attendance_daily_submissions_status_check check (status in ('draft','submitted','approved','reopened','cancelled')), constraint employee_attendance_daily_submissions_scope_date_unique unique (organization_id, company_id, site_id, attendance_date)
);
create index if not exists employee_attendance_daily_submissions_site_date_idx on public.employee_attendance_daily_submissions (organization_id, site_id, attendance_date);
create index if not exists employee_attendance_daily_submissions_company_date_idx on public.employee_attendance_daily_submissions (organization_id, company_id, attendance_date);
create index if not exists employee_attendance_daily_submissions_period_idx on public.employee_attendance_daily_submissions (period_id);
create index if not exists employee_attendance_daily_submissions_status_idx on public.employee_attendance_daily_submissions (status, attendance_date);

do $$
declare
  table_name text;
begin
  foreach table_name in array array['employee_attendance_periods','employee_attendance_day_locks','employee_attendance','employee_attendance_policies','employee_attendance_policy_layers','employee_attendance_post_lock_editors','employee_attendance_daily_submissions'] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
    execute format('grant all on table public.%I to service_role', table_name);
  end loop;
end $$;

commit;
