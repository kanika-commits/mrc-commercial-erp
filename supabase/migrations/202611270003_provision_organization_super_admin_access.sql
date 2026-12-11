-- Source-only forward migration for the clone control plane.
-- Requires 202611260003_organization_scoped_roles_and_permissions.sql.
-- The function remains service-role-only; tenant access is still enforced by
-- hostname, active membership, organization_modules, and these role rows.
-- Function ownership is inherited from the migration executor; apply as the
-- verified database owner/postgres role and verify pg_proc.proowner afterward.

do $$
begin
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
    raise exception using errcode = '42P01', message = 'Organization-scoped role columns are required before provisioning tenant Super Admin access.';
  end if;
end;
$$;

create or replace function public.provision_organization_control_plane(
  _actor_user_id uuid,
  _tenant_admin_user_id uuid,
  _organization_name text,
  _organization_code text,
  _hostname text,
  _slug text,
  _company_name text,
  _company_code text,
  _site_name text default null,
  _site_code text default null,
  _module_codes text[] default '{}'::text[],
  _primary_color text default null,
  _secondary_color text default null,
  _login_tagline text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_organization_id uuid;
  v_company_id uuid;
  v_site_id uuid;
  v_super_admin_role_id uuid;
  v_admin_email text;
  v_modules text[] := coalesce(_module_codes, '{}'::text[]);
  v_ready_modules constant text[] := array['companies', 'sites', 'users', 'tenant_branding'];
  v_existing_domain_org uuid;
  v_existing_company_id uuid;
  v_existing_site_id uuid;
begin
  if not exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = _actor_user_id
      and r.role_code = 'platform_owner'
      and r.organization_id is null
      and coalesce(r.status, 'active') = 'active'
  ) then
    raise exception using errcode = '42501', message = 'Platform Owner authorization is required.';
  end if;

  if _tenant_admin_user_id is null or not exists (select 1 from auth.users u where u.id = _tenant_admin_user_id) then
    raise exception using errcode = '22023', message = 'Tenant Super Admin Auth user is required.';
  end if;

  if nullif(btrim(_organization_name), '') is null
     or nullif(btrim(_organization_code), '') is null
     or nullif(btrim(_hostname), '') is null
     or nullif(btrim(_slug), '') is null
     or nullif(btrim(_company_name), '') is null
     or nullif(btrim(_company_code), '') is null then
    raise exception using errcode = '22023', message = 'Organization, hostname, slug, and company fields are required.';
  end if;

  if (_site_name is null) <> (_site_code is null) then
    raise exception using errcode = '22023', message = 'Site name and site code must be supplied together.';
  end if;

  if exists (select 1 from unnest(v_modules) requested(module_code) where not (requested.module_code = any(v_ready_modules))) then
    raise exception using errcode = '22023', message = 'Only source-verified ready modules may be enabled during organization provisioning.';
  end if;

  select organization_id into v_existing_domain_org
  from public.organization_domains
  where hostname = lower(btrim(_hostname))
  limit 1;
  if v_existing_domain_org is not null then
    select id into v_organization_id from public.organizations where id = v_existing_domain_org;
  else
    select id into v_organization_id from public.organizations where code = btrim(_organization_code) limit 1;
  end if;

  if v_organization_id is null then
    insert into public.organizations (name, code, status)
    values (btrim(_organization_name), btrim(_organization_code), 'active')
    returning id into v_organization_id;
  else
    if exists (select 1 from public.organizations where id = v_organization_id and code <> btrim(_organization_code)) then
      raise exception using errcode = '23505', message = 'Organization code belongs to a different organization.';
    end if;
    update public.organizations set name = btrim(_organization_name), status = 'active' where id = v_organization_id;
  end if;

  select id into v_existing_company_id
  from public.companies
  where organization_id = v_organization_id and company_code = btrim(_company_code)
  limit 1;
  if v_existing_company_id is null then
    insert into public.companies (organization_id, company_name, company_code, status)
    values (v_organization_id, btrim(_company_name), btrim(_company_code), 'active')
    returning id into v_company_id;
  else
    v_company_id := v_existing_company_id;
    update public.companies set company_name = btrim(_company_name), status = 'active' where id = v_company_id and organization_id = v_organization_id;
  end if;

  if exists (select 1 from public.organization_domains where hostname = lower(btrim(_hostname)) and organization_id <> v_organization_id) then
    raise exception using errcode = '23505', message = 'Hostname belongs to a different organization.';
  end if;
  insert into public.organization_domains (organization_id, hostname, slug, is_primary, status)
  values (v_organization_id, lower(btrim(_hostname)), lower(btrim(_slug)), true, 'active')
  on conflict (hostname) do update set organization_id = excluded.organization_id, slug = excluded.slug, is_primary = true, status = 'active';

  insert into public.organization_branding (organization_id, organization_name, primary_color, secondary_color, login_tagline)
  values (v_organization_id, btrim(_organization_name), _primary_color, _secondary_color, _login_tagline)
  on conflict (organization_id) do update set organization_name = excluded.organization_name,
    primary_color = coalesce(excluded.primary_color, public.organization_branding.primary_color),
    secondary_color = coalesce(excluded.secondary_color, public.organization_branding.secondary_color),
    login_tagline = coalesce(excluded.login_tagline, public.organization_branding.login_tagline);

  if _site_name is not null then
    select id into v_existing_site_id
    from public.sites
    where organization_id = v_organization_id and site_code = btrim(_site_code)
    limit 1;
    if v_existing_site_id is null then
      insert into public.sites (organization_id, company_id, site_name, site_code, status)
      values (v_organization_id, v_company_id, btrim(_site_name), btrim(_site_code), 'active')
      returning id into v_site_id;
    else
      v_site_id := v_existing_site_id;
      update public.sites set company_id = v_company_id, site_name = btrim(_site_name), status = 'active'
      where id = v_site_id and organization_id = v_organization_id;
    end if;
  end if;

  select u.email into v_admin_email from auth.users u where u.id = _tenant_admin_user_id;
  insert into public.profiles (id, email, full_name, status)
  values (_tenant_admin_user_id, v_admin_email, btrim(_organization_name) || ' Super Admin', 'active')
  on conflict (id) do update set email = excluded.email, status = 'active';

  select id into v_super_admin_role_id
  from public.roles
  where organization_id = v_organization_id and role_code = 'super_admin' and coalesce(status, 'active') = 'active'
  limit 1;
  if v_super_admin_role_id is null then
    insert into public.roles (organization_id, role_name, role_code, status, is_system_role)
    values (v_organization_id, 'Super Admin', 'super_admin', 'active', true)
    returning id into v_super_admin_role_id;
  end if;

  insert into public.organization_memberships (organization_id, user_id, membership_status, membership_type, is_primary, joined_at, invited_by)
  values (v_organization_id, _tenant_admin_user_id, 'active', 'member', true, now(), _actor_user_id)
  on conflict (organization_id, user_id) do update set membership_status = 'active', membership_type = 'member', is_primary = true, invited_by = excluded.invited_by;

  insert into public.user_roles (user_id, role_id, organization_id)
  values (_tenant_admin_user_id, v_super_admin_role_id, v_organization_id)
  on conflict do nothing;

  insert into public.user_access_assignments (user_id, organization_id, company_id, site_id)
  select _tenant_admin_user_id, v_organization_id, x.company_id, x.site_id
  from (values (null::uuid, null::uuid), (v_company_id, v_site_id)) x(company_id, site_id)
  where not exists (
    select 1 from public.user_access_assignments a
    where a.user_id = _tenant_admin_user_id and a.organization_id = v_organization_id
      and a.company_id is not distinct from x.company_id and a.site_id is not distinct from x.site_id
  );

  insert into public.organization_modules (organization_id, module_code, enabled)
  select v_organization_id, requested.module_code, true from unnest(v_modules) requested(module_code)
  on conflict (organization_id, module_code) do update set enabled = true;

  insert into public.role_permissions (organization_id, role_id, module_code, action_code, allowed)
  select v_organization_id, v_super_admin_role_id, p.module_code, p.action_code, true
  from (values
    ('companies','view'), ('companies','add'), ('companies','edit'), ('companies','delete'),
    ('sites','view'), ('sites','add'), ('sites','edit'), ('sites','delete'),
    ('users','view'), ('users','add'), ('users','edit'), ('users','delete'),
    ('tenant_branding','view'), ('tenant_branding','edit')
  ) p(module_code, action_code)
  where p.module_code = any(v_modules)
    and not exists (
      select 1 from public.role_permissions rp
      where rp.organization_id = v_organization_id and rp.role_id = v_super_admin_role_id
        and rp.module_code = p.module_code and rp.action_code = p.action_code
    );

  return jsonb_build_object('organization_id', v_organization_id, 'company_id', v_company_id, 'site_id', v_site_id, 'tenant_admin_user_id', _tenant_admin_user_id, 'role_id', v_super_admin_role_id);
end;
$$;

revoke all on function public.provision_organization_control_plane(
  uuid, uuid, text, text, text, text, text, text, text, text, text[], text, text, text
) from public, anon, authenticated;
grant execute on function public.provision_organization_control_plane(
  uuid, uuid, text, text, text, text, text, text, text, text, text[], text, text, text
) to service_role;
