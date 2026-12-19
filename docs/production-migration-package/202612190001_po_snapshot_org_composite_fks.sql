begin;

-- Separate additive proposal; do not run until the read-only mismatch query is zero.
-- Nullable snapshot IDs remain valid. Locking is bounded and the constraints are
-- initially NOT VALID so existing rows are not rewritten during deployment.
set local lock_timeout = '5s';
set local statement_timeout = '5min';

create unique index if not exists hr_employees_org_id_uidx
  on public.hr_employees (organization_id, id);
create unique index if not exists hr_designations_org_id_uidx
  on public.hr_designations (organization_id, id);
create unique index if not exists employee_signature_profiles_org_id_uidx
  on public.employee_signature_profiles (organization_id, id);

alter table public.procurement_purchase_orders
  add constraint procurement_po_approved_employee_org_fk
  foreign key (organization_id, approved_by_employee_id)
  references public.hr_employees (organization_id, id)
  not valid;

alter table public.procurement_purchase_orders
  add constraint procurement_po_approved_designation_org_fk
  foreign key (organization_id, approved_by_designation_id)
  references public.hr_designations (organization_id, id)
  not valid;

alter table public.procurement_purchase_orders
  add constraint procurement_po_approved_signature_org_fk
  foreign key (organization_id, approved_signature_profile_id)
  references public.employee_signature_profiles (organization_id, id)
  not valid;

commit;
