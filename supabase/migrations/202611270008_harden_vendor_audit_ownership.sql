-- Source-only forward hardening for vendor audit ownership.
-- This intentionally fails before changing the table when existing audit rows
-- cannot be proven to belong to the same organization as their vendor.
begin;

do $$
begin
  if exists (
    select 1
    from public.vendor_audit_logs l
    left join public.vendors v on v.id = l.vendor_id
    where l.organization_id is null
       or v.id is null
       or v.organization_id <> l.organization_id
  ) then
    raise exception 'vendor_audit_logs contains null, orphaned, or cross-organization ownership; review existing rows before applying this migration';
  end if;
end $$;

alter table public.vendor_audit_logs
  alter column organization_id set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.vendor_audit_logs'::regclass
      and conname = 'vendor_audit_logs_organization_fk'
  ) then
    alter table public.vendor_audit_logs
      add constraint vendor_audit_logs_organization_fk
      foreign key (organization_id) references public.organizations(id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.vendor_audit_logs'::regclass
      and conname = 'vendor_audit_logs_vendor_organization_fk'
  ) then
    alter table public.vendor_audit_logs
      add constraint vendor_audit_logs_vendor_organization_fk
      foreign key (vendor_id, organization_id)
      references public.vendors(id, organization_id);
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from public.vendor_audit_logs
    where action not in ('created', 'updated', 'restored', 'delete')
  ) then
    raise exception 'vendor_audit_logs contains an unsupported action value';
  end if;

  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.vendor_audit_logs'::regclass
      and conname = 'vendor_audit_logs_action_check'
  ) then
    alter table public.vendor_audit_logs drop constraint vendor_audit_logs_action_check;
  end if;

  alter table public.vendor_audit_logs
    add constraint vendor_audit_logs_action_check
    check (action in ('created', 'updated', 'restored', 'delete'));
end $$;

commit;
