-- Clone-only additive compatibility for the read-only Pilot RA Bill list.
-- Deliberately excludes soft-delete RPCs and data backfills.
alter table if exists public.work_order_pilot_ra_bills
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid,
  add column if not exists deletion_reason text,
  add column if not exists deleted_from_status text;

create table if not exists public.work_order_pilot_ra_bill_deletion_audit (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  ra_bill_id uuid not null references public.work_order_pilot_ra_bills(id),
  actor_id uuid not null,
  deleted_at timestamptz not null default now(),
  reason text not null,
  prior_status text not null,
  unique (ra_bill_id)
);

create index if not exists work_order_pilot_ra_bill_deletion_audit_org_idx
  on public.work_order_pilot_ra_bill_deletion_audit(organization_id, deleted_at desc);

grant all on public.work_order_pilot_ra_bill_deletion_audit to service_role;
