begin;

-- Source-backed catalog compatibility only. This restores the existing
-- Employee Attendance Policy module metadata; it does not assign the module
-- to any organization, alter readiness, or change organization permissions.
do $$
declare
  existing public.erp_modules%rowtype;
begin
  select * into existing
  from public.erp_modules
  where module_code = 'hr_employee_attendance_policy';

  if found then
    if existing.module_group is distinct from 'settings'
      or existing.module_name is distinct from 'Employee Attendance Policy'
      or existing.route is distinct from '/settings/policies/employee-attendance'
      or existing.sort_order is distinct from 82
      or existing.status is distinct from 'active' then
      raise exception 'Refusing to alter conflicting hr_employee_attendance_policy catalog metadata';
    end if;
  else
    insert into public.erp_modules (module_group, module_code, module_name, route, sort_order, status)
    values ('settings', 'hr_employee_attendance_policy', 'Employee Attendance Policy', '/settings/policies/employee-attendance', 82, 'active');
  end if;
end $$;

commit;
