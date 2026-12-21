begin;
set local lock_timeout = '5s';
set local statement_timeout = '5min';

do $$
declare
  expected text[] := array[
    'procurement_po_approved_employee_org_fk',
    'procurement_po_approved_designation_org_fk',
    'procurement_po_approved_signature_org_fk'
  ];
  actual text;
begin
  foreach actual in array expected loop
    if not exists (
      select 1 from pg_constraint c
      where c.conname = actual
        and c.conrelid = 'public.procurement_purchase_orders'::regclass
        and not c.convalidated
        and pg_get_constraintdef(c.oid) in (
          'FOREIGN KEY (organization_id, approved_by_employee_id) REFERENCES hr_employees(organization_id, id) NOT VALID',
          'FOREIGN KEY (organization_id, approved_by_designation_id) REFERENCES hr_designations(organization_id, id) NOT VALID',
          'FOREIGN KEY (organization_id, approved_signature_profile_id) REFERENCES employee_signature_profiles(organization_id, id) NOT VALID'
        )
    ) then raise exception 'Refusing rollback: release constraint identity mismatch: %', actual; end if;
  end loop;
end $$;

alter table public.procurement_purchase_orders
  drop constraint procurement_po_approved_employee_org_fk,
  drop constraint procurement_po_approved_designation_org_fk,
  drop constraint procurement_po_approved_signature_org_fk;
drop index if exists public.hr_employees_org_id_uidx;
drop index if exists public.hr_designations_org_id_uidx;
drop index if exists public.employee_signature_profiles_org_id_uidx;
commit;
