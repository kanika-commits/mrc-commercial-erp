begin;

do $$
declare
  required_table text;
begin
  foreach required_table in array array[
    'hr_departments',
    'hr_designations',
    'hr_employees',
    'reimbursement_claims',
    'reimbursement_documents',
    'reimbursement_status_history',
    'employee_documents',
    'employee_employment_history',
    'employee_salary_history',
    'employee_import_batches',
    'employee_import_rows',
    'employee_compliance_records',
    'employee_document_import_batches',
    'employee_document_import_rows',
    'employee_attendance_periods',
    'employee_attendance_day_locks',
    'employee_attendance',
    'employee_attendance_daily_submissions',
    'employee_attendance_policies',
    'employee_attendance_policy_layers',
    'employee_attendance_post_lock_editors',
    'employee_signature_profiles',
    'erp_audit_logs'
  ] loop
    if to_regclass(format('public.%I', required_table)) is null then
      raise exception
        'HR tenant hardening requires public.% to exist; apply its foundation migration first.',
        required_table;
    end if;
  end loop;
end $$;

-- These routes use trusted tenant context and the server-side admin client.
-- Browser roles must not bypass those checks through direct table access.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'hr_departments',
    'hr_designations',
    'hr_employees',
    'reimbursement_claims',
    'reimbursement_documents',
    'reimbursement_status_history',
    'employee_documents',
    'employee_employment_history',
    'employee_salary_history',
    'employee_import_batches',
    'employee_import_rows',
    'employee_compliance_records',
    'employee_document_import_batches',
    'employee_document_import_rows',
    'employee_attendance_periods',
    'employee_attendance_day_locks',
    'employee_attendance',
    'employee_attendance_daily_submissions',
    'employee_attendance_policies',
    'employee_attendance_policy_layers',
    'employee_attendance_post_lock_editors',
    'employee_signature_profiles',
    'erp_audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
    execute format('grant all on table public.%I to service_role', table_name);
  end loop;
end $$;

-- The current import route executes the import in server code. The older
-- SECURITY DEFINER RPC must not remain callable by browser roles.
do $$
begin
  if to_regprocedure('public.execute_employee_import_row(uuid,uuid,uuid,text,text)') is not null then
    revoke all on function public.execute_employee_import_row(uuid, uuid, uuid, text, text)
      from public, anon, authenticated;
    grant execute on function public.execute_employee_import_row(uuid, uuid, uuid, text, text)
      to service_role;
  end if;
end $$;

-- Parent keys make organization ownership enforceable in composite foreign keys.
create unique index if not exists companies_id_organization_uidx
  on public.companies (id, organization_id);
create unique index if not exists sites_id_organization_uidx
  on public.sites (id, organization_id);
create unique index if not exists hr_departments_id_organization_uidx
  on public.hr_departments (id, organization_id);
create unique index if not exists hr_designations_id_organization_uidx
  on public.hr_designations (id, organization_id);
create unique index if not exists hr_employees_id_organization_uidx
  on public.hr_employees (id, organization_id);
create unique index if not exists reimbursement_claims_id_organization_uidx
  on public.reimbursement_claims (id, organization_id);
create unique index if not exists employee_attendance_periods_id_organization_uidx
  on public.employee_attendance_periods (id, organization_id);
create unique index if not exists employee_attendance_policies_id_organization_uidx
  on public.employee_attendance_policies (id, organization_id);
create unique index if not exists employee_document_import_batches_id_organization_uidx
  on public.employee_document_import_batches (id, organization_id);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'hr_designations_department_organization_fkey') then
    alter table public.hr_designations
      add constraint hr_designations_department_organization_fkey
      foreign key (department_id, organization_id)
      references public.hr_departments (id, organization_id)
      on delete set null (department_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'hr_employees_company_organization_fkey') then
    alter table public.hr_employees
      add constraint hr_employees_company_organization_fkey
      foreign key (company_id, organization_id)
      references public.companies (id, organization_id)
      on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'hr_employees_site_organization_fkey') then
    alter table public.hr_employees
      add constraint hr_employees_site_organization_fkey
      foreign key (site_id, organization_id)
      references public.sites (id, organization_id)
      on delete set null (site_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'hr_employees_department_organization_fkey') then
    alter table public.hr_employees
      add constraint hr_employees_department_organization_fkey
      foreign key (department_id, organization_id)
      references public.hr_departments (id, organization_id)
      on delete set null (department_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'hr_employees_designation_organization_fkey') then
    alter table public.hr_employees
      add constraint hr_employees_designation_organization_fkey
      foreign key (designation_id, organization_id)
      references public.hr_designations (id, organization_id)
      on delete set null (designation_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'hr_employees_manager_organization_fkey') then
    alter table public.hr_employees
      add constraint hr_employees_manager_organization_fkey
      foreign key (reporting_manager_id, organization_id)
      references public.hr_employees (id, organization_id)
      on delete set null (reporting_manager_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reimbursement_claims_company_organization_fkey') then
    alter table public.reimbursement_claims
      add constraint reimbursement_claims_company_organization_fkey
      foreign key (company_id, organization_id)
      references public.companies (id, organization_id)
      on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reimbursement_claims_site_organization_fkey') then
    alter table public.reimbursement_claims
      add constraint reimbursement_claims_site_organization_fkey
      foreign key (site_id, organization_id)
      references public.sites (id, organization_id)
      on delete set null (site_id) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reimbursement_claims_employee_organization_fkey') then
    alter table public.reimbursement_claims
      add constraint reimbursement_claims_employee_organization_fkey
      foreign key (employee_id, organization_id)
      references public.hr_employees (id, organization_id)
      on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reimbursement_documents_claim_organization_fkey') then
    alter table public.reimbursement_documents
      add constraint reimbursement_documents_claim_organization_fkey
      foreign key (reimbursement_claim_id, organization_id)
      references public.reimbursement_claims (id, organization_id)
      on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reimbursement_status_history_claim_organization_fkey') then
    alter table public.reimbursement_status_history
      add constraint reimbursement_status_history_claim_organization_fkey
      foreign key (reimbursement_claim_id, organization_id)
      references public.reimbursement_claims (id, organization_id)
      on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_documents_employee_organization_fkey') then
    alter table public.employee_documents
      add constraint employee_documents_employee_organization_fkey
      foreign key (employee_id, organization_id)
      references public.hr_employees (id, organization_id)
      on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_employment_history_employee_organization_fkey') then
    alter table public.employee_employment_history
      add constraint employee_employment_history_employee_organization_fkey
      foreign key (employee_id, organization_id)
      references public.hr_employees (id, organization_id)
      on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_salary_history_employee_organization_fkey') then
    alter table public.employee_salary_history
      add constraint employee_salary_history_employee_organization_fkey
      foreign key (employee_id, organization_id)
      references public.hr_employees (id, organization_id)
      on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_compliance_records_employee_organization_fkey') then
    alter table public.employee_compliance_records
      add constraint employee_compliance_records_employee_organization_fkey
      foreign key (employee_id, organization_id)
      references public.hr_employees (id, organization_id)
      on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_attendance_periods_company_organization_fkey') then
    alter table public.employee_attendance_periods
      add constraint employee_attendance_periods_company_organization_fkey
      foreign key (company_id, organization_id)
      references public.companies (id, organization_id)
      on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_attendance_periods_site_organization_fkey') then
    alter table public.employee_attendance_periods
      add constraint employee_attendance_periods_site_organization_fkey
      foreign key (site_id, organization_id)
      references public.sites (id, organization_id)
      on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_attendance_employee_organization_fkey') then
    alter table public.employee_attendance
      add constraint employee_attendance_employee_organization_fkey
      foreign key (employee_id, organization_id)
      references public.hr_employees (id, organization_id)
      on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_attendance_period_organization_fkey') then
    alter table public.employee_attendance
      add constraint employee_attendance_period_organization_fkey
      foreign key (period_id, organization_id)
      references public.employee_attendance_periods (id, organization_id)
      on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_attendance_daily_submission_period_organization_fkey') then
    alter table public.employee_attendance_daily_submissions
      add constraint employee_attendance_daily_submission_period_organization_fkey
      foreign key (period_id, organization_id)
      references public.employee_attendance_periods (id, organization_id)
      on delete restrict not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_attendance_policy_layers_policy_organization_fkey') then
    alter table public.employee_attendance_policy_layers
      add constraint employee_attendance_policy_layers_policy_organization_fkey
      foreign key (policy_id, organization_id)
      references public.employee_attendance_policies (id, organization_id)
      on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_attendance_post_lock_editors_policy_organization_fkey') then
    alter table public.employee_attendance_post_lock_editors
      add constraint employee_attendance_post_lock_editors_policy_organization_fkey
      foreign key (policy_id, organization_id)
      references public.employee_attendance_policies (id, organization_id)
      on delete cascade not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'employee_signature_profiles_employee_organization_fkey') then
    alter table public.employee_signature_profiles
      add constraint employee_signature_profiles_employee_organization_fkey
      foreign key (employee_id, organization_id)
      references public.hr_employees (id, organization_id)
      on delete cascade not valid;
  end if;
end $$;

commit;
