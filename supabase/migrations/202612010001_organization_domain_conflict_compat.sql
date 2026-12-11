-- Clone-only compatibility for provision_organization_control_plane.
--
-- The existing organization_domains hostname uniqueness is a partial unique
-- index (hostname) where hostname is not null. PostgreSQL cannot infer that
-- index for the RPC's ON CONFLICT (hostname) target unless the conflict target
-- carries the predicate. A second, non-partial unique index preserves the
-- existing index and makes the already-installed RPC's conflict target valid.
-- Existing non-null hostnames are already unique by the original index, so
-- this does not rewrite or remove any data.

begin;

do $$
begin
  if to_regclass('public.organization_domains') is null then
    raise exception using errcode = '42P01', message = 'organization_domains is required before the provisioning compatibility fix.';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'organization_domains'
      and column_name = 'hostname'
  ) then
    raise exception using errcode = '42703', message = 'organization_domains.hostname is required before the provisioning compatibility fix.';
  end if;
end;
$$;

create unique index if not exists organization_domains_hostname_conflict_compat_uidx
  on public.organization_domains (hostname);

do $$
begin
  if to_regprocedure(
    'public.provision_organization_control_plane(uuid,uuid,text,text,text,text,text,text,text,text,text[],text,text,text)'
  ) is null then
    raise exception using errcode = '42883', message = 'The installed provision_organization_control_plane RPC is required before this compatibility fix.';
  end if;
end;
$$;

commit;
