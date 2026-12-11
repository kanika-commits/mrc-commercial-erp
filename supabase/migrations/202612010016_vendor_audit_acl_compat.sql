begin;

-- Clone-only security compatibility for vendor_audit_logs.
-- Ownership constraints are established by 202611270008; this migration
-- closes the remaining table ACL/RLS gap without changing audit data.

do $$
begin
  if to_regclass('public.vendor_audit_logs') is null then
    raise exception 'Cannot harden vendor_audit_logs: table is missing';
  end if;

  if not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'vendor_audit_logs'
      and c.relkind in ('r', 'p')
  ) then
    raise exception 'Cannot harden vendor_audit_logs: relation is not a table or partitioned table';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'vendor_audit_logs'
      and column_name = 'organization_id'
  ) then
    raise exception 'Cannot harden vendor_audit_logs: organization_id is missing';
  end if;

  if exists (select 1 from public.vendor_audit_logs where organization_id is null) then
    raise exception 'Cannot harden vendor_audit_logs: NULL organization_id rows exist';
  end if;
end $$;

alter table public.vendor_audit_logs enable row level security;
revoke all on table public.vendor_audit_logs from public, anon, authenticated;
grant all on table public.vendor_audit_logs to service_role;

do $$
begin
  if exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'vendor_audit_logs'
      and exists (
        select 1
        from unnest(roles) role_name
        where lower(role_name) in ('public', 'anon', 'authenticated')
      )
  ) then
    raise exception 'Cannot harden vendor_audit_logs: browser-role policy exists';
  end if;
end $$;

commit;
