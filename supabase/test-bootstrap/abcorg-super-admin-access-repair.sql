-- SOURCE-ONLY MANUAL REPAIR — ERP Clone Local TEST ONLY
--
-- Repairs the existing ABCOrg Super Admin after the organization-scoped role
-- migrations have been applied. This script intentionally does not call the
-- organization-provisioning function and does not modify global roles,
-- global assignments, global permissions, organization data, or entitlements.
--
-- Expected current state:
--   organization: 414120f9-275e-451f-bcef-7312f984c805 (ABCOrg, code AO)
--   hostname:     abcorg.localhost (active)
--   user:         053a19e9-f345-47c0-9d96-1808a98f994f
--   enabled:      companies, sites, users
--
-- Run only after confirming the Supabase dashboard project is ERP Clone Local.

begin;

do $$
declare
  v_org uuid := '414120f9-275e-451f-bcef-7312f984c805';
  v_user uuid := '053a19e9-f345-47c0-9d96-1808a98f994f';
  v_role uuid;
  v_role_count integer;
  v_membership_count integer;
  v_enabled_count integer;
  v_module_code text;
begin
  if to_regclass('public.organizations') is null
     or to_regclass('public.organization_domains') is null
     or to_regclass('public.organization_modules') is null
     or to_regclass('public.organization_memberships') is null
     or to_regclass('public.roles') is null
     or to_regclass('public.user_roles') is null
     or to_regclass('public.role_permissions') is null then
    raise exception using errcode = '42P01',
      message = 'ABCOrg repair requires the Phase 1 control-plane tables and organization-scoped role migration.';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'roles' and column_name = 'organization_id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'user_roles' and column_name = 'organization_id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'role_permissions' and column_name = 'organization_id'
  ) then
    raise exception using errcode = '42P01',
      message = 'ABCOrg repair requires organization_id on roles, user_roles, and role_permissions.';
  end if;

  if not exists (
    select 1 from public.organizations
    where id = v_org and code = 'AO' and name = 'ABCOrg' and status = 'active'
  ) then
    raise exception using errcode = '23514',
      message = 'ABCOrg identity assertion failed; no organization rows were changed.';
  end if;

  if (select count(*) from public.organization_domains
      where hostname = 'abcorg.localhost'
        and organization_id = v_org
        and status = 'active') <> 1
     or exists (
       select 1 from public.organization_domains
       where hostname = 'abcorg.localhost'
         and (organization_id <> v_org or status <> 'active')
     ) then
    raise exception using errcode = '23514',
      message = 'ABCOrg hostname assertion failed; expected exactly one active abcorg.localhost mapping.';
  end if;

  select count(*) into v_membership_count
  from public.organization_memberships
  where organization_id = v_org
    and user_id = v_user
    and membership_status = 'active';
  if v_membership_count <> 1 then
    raise exception using errcode = '23514',
      message = 'ABCOrg membership assertion failed; expected exactly one active membership.';
  end if;

  select count(*) into v_enabled_count
  from public.organization_modules
  where organization_id = v_org and enabled = true
    and module_code in ('companies', 'sites', 'users');
  if v_enabled_count <> 3
     or exists (
       select 1 from public.organization_modules
       where organization_id = v_org and enabled = true
         and module_code not in ('companies', 'sites', 'users')
     ) then
    raise exception using errcode = '23514',
      message = 'ABCOrg entitlement assertion failed; expected only enabled companies, sites, and users modules.';
  end if;

  foreach v_module_code in array array['companies', 'sites', 'users'] loop
    if not exists (
      select 1
      from public.erp_modules
      where module_code = v_module_code and status = 'active'
    ) then
      raise exception using errcode = '23514',
        message = format('ABCOrg repair requires active catalog module %s; no source-verified permission will be granted for it.', v_module_code);
    end if;
  end loop;

  -- Refuse an ambiguous or malformed existing tenant role instead of silently
  -- selecting one and leaving another active.
  select count(*) into v_role_count
  from public.roles
  where organization_id = v_org and role_code = 'super_admin';
  if v_role_count > 1 then
    raise exception using errcode = '23514',
      message = 'ABCOrg has multiple organization-owned super_admin roles; repair refused.';
  end if;

  if v_role_count = 1 then
    select id into v_role
    from public.roles
    where organization_id = v_org and role_code = 'super_admin';
    if exists (
      select 1 from public.roles
      where id = v_role and (
        coalesce(role_name, '') <> 'Super Admin'
        or coalesce(status, 'active') <> 'active'
        or coalesce(is_system_role, false) <> true
      )
    ) then
      raise exception using errcode = '23514',
        message = 'ABCOrg super_admin role exists but is inactive or not a system role; repair refused.';
    end if;
  else
    insert into public.roles (organization_id, role_name, role_code, status, is_system_role)
    values (v_org, 'Super Admin', 'super_admin', 'active', true)
    returning id into v_role;
  end if;

  -- This is the only user-role row this repair creates: the selected user in
  -- the selected organization. Existing global NULL-organization rows remain.
  insert into public.user_roles (user_id, role_id, organization_id)
  select v_user, v_role, v_org
  where not exists (
    select 1 from public.user_roles
    where user_id = v_user and role_id = v_role and organization_id = v_org
  );

  -- These are the exact source-defined Super Admin permissions used by
  -- provision_organization_control_plane for the three enabled ready modules.
  if exists (
    select 1
    from public.role_permissions rp
    join (values
      ('companies', 'view'), ('companies', 'add'), ('companies', 'edit'), ('companies', 'delete'),
      ('sites', 'view'), ('sites', 'add'), ('sites', 'edit'), ('sites', 'delete'),
      ('users', 'view'), ('users', 'add'), ('users', 'edit'), ('users', 'delete')
    ) p(module_code, action_code)
      on p.module_code = rp.module_code and p.action_code = rp.action_code
    where rp.organization_id = v_org
      and rp.role_id = v_role
      and rp.allowed is distinct from true
  ) then
    raise exception using errcode = '23514',
      message = 'ABCOrg has a conflicting denied Super Admin permission; repair refused.';
  end if;

  insert into public.role_permissions (organization_id, role_id, module_code, action_code, allowed)
  select v_org, v_role, p.module_code, p.action_code, true
  from (values
    ('companies', 'view'), ('companies', 'add'), ('companies', 'edit'), ('companies', 'delete'),
    ('sites', 'view'), ('sites', 'add'), ('sites', 'edit'), ('sites', 'delete'),
    ('users', 'view'), ('users', 'add'), ('users', 'edit'), ('users', 'delete')
  ) p(module_code, action_code)
  where not exists (
    select 1 from public.role_permissions rp
    where rp.organization_id = v_org
      and rp.role_id = v_role
      and rp.module_code = p.module_code
      and rp.action_code = p.action_code
  );
end;
$$;

commit;

-- Read-only post-application checks. These return identifiers/codes only.
select organization_id, user_id, membership_status, membership_type
from public.organization_memberships
where organization_id = '414120f9-275e-451f-bcef-7312f984c805'
  and user_id = '053a19e9-f345-47c0-9d96-1808a98f994f';

select r.id as role_id, r.organization_id, r.role_code, r.status, ur.user_id
from public.roles r
join public.user_roles ur on ur.role_id = r.id and ur.organization_id = r.organization_id
where r.organization_id = '414120f9-275e-451f-bcef-7312f984c805'
  and ur.user_id = '053a19e9-f345-47c0-9d96-1808a98f994f'
  and r.role_code = 'super_admin';

select module_code, action_code, allowed
from public.role_permissions
where organization_id = '414120f9-275e-451f-bcef-7312f984c805'
  and role_id = (
    select id from public.roles
    where organization_id = '414120f9-275e-451f-bcef-7312f984c805'
      and role_code = 'super_admin'
  )
order by module_code, action_code;

select module_code, enabled
from public.organization_modules
where organization_id = '414120f9-275e-451f-bcef-7312f984c805'
order by module_code;
