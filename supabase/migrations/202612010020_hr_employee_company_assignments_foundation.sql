-- Tenant-safe foundation for PO approver company/designation eligibility.
-- This migration creates no assignments, roles, permissions, catalog rows, or entitlements.
-- Assignment management remains a server-side application responsibility.

begin;

do $$
declare
  required_table text;
begin
  foreach required_table in array array[
    'organizations', 'companies', 'hr_employees', 'hr_designations'
  ] loop
    if to_regclass(format('public.%I', required_table)) is null then
      raise exception
        '202612010020 requires public.% to exist before creating employee company assignments',
        required_table;
    end if;
  end loop;
end $$;

-- Composite parent keys are required so a child row cannot mix organization
-- ownership across employee, company, or designation references.
do $$
declare
  parent_table text;
  id_attnum smallint;
  organization_attnum smallint;
begin
  foreach parent_table in array array['companies', 'hr_employees', 'hr_designations'] loop
    select a.attnum into id_attnum
      from pg_attribute a
     where a.attrelid = format('public.%I', parent_table)::regclass
       and a.attname = 'id'
       and not a.attisdropped;
    select a.attnum into organization_attnum
      from pg_attribute a
     where a.attrelid = format('public.%I', parent_table)::regclass
       and a.attname = 'organization_id'
       and not a.attisdropped;

    if id_attnum is null or organization_attnum is null then
      raise exception '202612010020 requires %.id and %.organization_id', parent_table, parent_table;
    end if;

    if not exists (
      select 1
        from pg_index i
       where i.indrelid = format('public.%I', parent_table)::regclass
         and i.indisunique
         and i.indpred is null
         and i.indnkeyatts = 2
         and (
           select array_agg(k.attnum order by k.ord)
             from unnest(i.indkey) with ordinality as k(attnum, ord)
            where k.ord <= i.indnkeyatts
         ) = array[id_attnum, organization_attnum]::smallint[]
    ) then
      raise exception
        '202612010020 requires a non-partial unique (id, organization_id) key on public.%',
        parent_table;
    end if;
  end loop;
end $$;

create table if not exists public.hr_employee_company_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  employee_id uuid not null,
  company_id uuid not null,
  designation_id uuid not null,
  status text not null default 'active',
  effective_from date,
  effective_to date,
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  constraint hr_employee_company_assignments_status_ck
    check (status in ('active', 'inactive')),
  constraint hr_employee_company_assignments_dates_ck
    check (effective_to is null or effective_from is null or effective_to >= effective_from)
);

do $$
declare
  required_column text;
begin
  foreach required_column in array array[
    'id', 'organization_id', 'employee_id', 'company_id', 'designation_id',
    'status', 'effective_from', 'effective_to', 'created_at', 'updated_at'
  ] loop
    if not exists (
      select 1
        from information_schema.columns
       where table_schema = 'public'
         and table_name = 'hr_employee_company_assignments'
         and column_name = required_column
    ) then
      raise exception
        '202612010020 found an incompatible hr_employee_company_assignments shape; missing column %',
        required_column;
    end if;
  end loop;
end $$;

do $$
declare
  expected_pair text;
  required_column text;
  expected_type text;
  actual_type text;
begin
  foreach expected_pair in array array[
    'id:uuid',
    'organization_id:uuid',
    'employee_id:uuid',
    'company_id:uuid',
    'designation_id:uuid',
    'status:text',
    'effective_from:date',
    'effective_to:date',
    'created_at:timestamp with time zone',
    'updated_at:timestamp with time zone'
  ] loop
    required_column := split_part(expected_pair, ':', 1);
    expected_type := substring(expected_pair from position(':' in expected_pair) + 1);
    select format_type(a.atttypid, a.atttypmod)
      into actual_type
      from pg_attribute a
     where a.attrelid = 'public.hr_employee_company_assignments'::regclass
       and a.attname = required_column
       and not a.attisdropped;
    if actual_type is distinct from expected_type then
      raise exception
        '202612010020 found incompatible type for hr_employee_company_assignments.%; expected %, found %',
        required_column, expected_type, actual_type;
    end if;
  end loop;
end $$;

do $$
begin
  if exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'hr_employee_company_assignments'
       and column_name in ('id', 'organization_id', 'employee_id', 'company_id', 'designation_id', 'status', 'created_at')
       and is_nullable = 'YES'
  ) then
    raise exception
      '202612010020 requires id, ownership, status, and created_at columns to be NOT NULL';
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.hr_employee_company_assignments'::regclass
       and conname = 'hr_employee_company_assignments_organization_fk'
  ) then
    alter table public.hr_employee_company_assignments
      add constraint hr_employee_company_assignments_organization_fk
      foreign key (organization_id) references public.organizations(id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.hr_employee_company_assignments'::regclass
       and conname = 'hr_employee_company_assignments_employee_organization_fk'
  ) then
    alter table public.hr_employee_company_assignments
      add constraint hr_employee_company_assignments_employee_organization_fk
      foreign key (employee_id, organization_id)
      references public.hr_employees(id, organization_id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.hr_employee_company_assignments'::regclass
       and conname = 'hr_employee_company_assignments_company_organization_fk'
  ) then
    alter table public.hr_employee_company_assignments
      add constraint hr_employee_company_assignments_company_organization_fk
      foreign key (company_id, organization_id)
      references public.companies(id, organization_id) on delete restrict;
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.hr_employee_company_assignments'::regclass
       and conname = 'hr_employee_company_assignments_designation_organization_fk'
  ) then
    alter table public.hr_employee_company_assignments
      add constraint hr_employee_company_assignments_designation_organization_fk
      foreign key (designation_id, organization_id)
      references public.hr_designations(id, organization_id) on delete restrict;
  end if;
end $$;

create index if not exists hr_employee_company_assignments_scope_idx
  on public.hr_employee_company_assignments (organization_id, employee_id, company_id, status);

-- Enforce the approved history rule without requiring a new extension: active
-- periods for one employee/company may not overlap. The transaction advisory
-- lock closes the concurrent-write race for the same organization/employee/company.
create or replace function public.guard_hr_employee_company_assignment_period()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'active' then
    perform pg_advisory_xact_lock(
      hashtextextended(
        new.organization_id::text || ':' || new.employee_id::text || ':' || new.company_id::text,
        202612010020
      )
    );

    if exists (
      select 1
        from public.hr_employee_company_assignments existing
       where existing.organization_id = new.organization_id
         and existing.employee_id = new.employee_id
         and existing.company_id = new.company_id
         and existing.status = 'active'
         and existing.id <> new.id
         and daterange(
               coalesce(existing.effective_from, '-infinity'::date),
               coalesce(existing.effective_to, 'infinity'::date),
               '[]'
             ) && daterange(
               coalesce(new.effective_from, '-infinity'::date),
               coalesce(new.effective_to, 'infinity'::date),
               '[]'
             )
    ) then
      raise exception
        'An active employee/company assignment already covers the requested effective period.';
    end if;
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1
      from pg_trigger
     where tgrelid = 'public.hr_employee_company_assignments'::regclass
       and tgname = 'hr_employee_company_assignments_period_guard'
       and not tgisinternal
  ) then
    create trigger hr_employee_company_assignments_period_guard
    before insert or update of organization_id, employee_id, company_id, status, effective_from, effective_to
    on public.hr_employee_company_assignments
    for each row execute function public.guard_hr_employee_company_assignment_period();
  end if;
end $$;

alter table public.hr_employee_company_assignments enable row level security;
revoke all on table public.hr_employee_company_assignments from public, anon, authenticated;
grant all on table public.hr_employee_company_assignments to service_role;

revoke all on function public.guard_hr_employee_company_assignment_period() from public, anon, authenticated;
grant execute on function public.guard_hr_employee_company_assignment_period() to service_role;

-- The approval RPC remains the only approved consumer in this migration set.
-- It is service-role-only and performs the employee/user, organization, company,
-- designation, status, and current-date checks before approving a PO.

commit;
