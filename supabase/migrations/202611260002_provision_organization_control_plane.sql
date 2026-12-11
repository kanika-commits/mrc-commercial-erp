-- Candidate clone-only control-plane provisioning RPC.
-- The route authorizes the Platform Owner and creates/locates the Auth user;
-- this function makes the public control-plane writes one database transaction.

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
begin
  if not exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = _actor_user_id
      and r.role_code = 'platform_owner'
      and coalesce(r.status, 'active') = 'active'
  ) then
    raise exception using errcode = '42501', message = 'Platform Owner authorization is required.';
  end if;

  if _tenant_admin_user_id is null or not exists (
    select 1 from auth.users u where u.id = _tenant_admin_user_id
  ) then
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

  if exists (
    select 1
    from unnest(v_modules) requested(module_code)
    left join public.erp_modules m
      on m.module_code = requested.module_code
     and m.status = 'active'
    where m.module_code is null
  ) then
    raise exception using errcode = '22023', message = 'One or more requested modules are not active catalog modules.';
  end if;

  select u.email into v_admin_email from auth.users u where u.id = _tenant_admin_user_id;

  insert into public.organizations (name, code, status)
  values (btrim(_organization_name), btrim(_organization_code), 'active')
  returning id into v_organization_id;

  insert into public.companies (organization_id, company_name, company_code, status)
  values (v_organization_id, btrim(_company_name), btrim(_company_code), 'active')
  returning id into v_company_id;

  insert into public.organization_domains (organization_id, hostname, slug, is_primary, status)
  values (v_organization_id, lower(btrim(_hostname)), lower(btrim(_slug)), true, 'active');

  insert into public.organization_branding (
    organization_id, organization_name, primary_color, secondary_color, login_tagline
  )
  values (v_organization_id, btrim(_organization_name), _primary_color, _secondary_color, _login_tagline);

  if _site_name is not null then
    insert into public.sites (organization_id, company_id, site_name, site_code, status)
    values (v_organization_id, v_company_id, btrim(_site_name), btrim(_site_code), 'active')
    returning id into v_site_id;
  end if;

  insert into public.profiles (id, email, full_name, status)
  values (_tenant_admin_user_id, v_admin_email, btrim(_organization_name) || ' Super Admin', 'active')
  on conflict (id) do update set email = excluded.email, status = 'active';

  select r.id into v_super_admin_role_id
  from public.roles r
  where r.role_code = 'super_admin'
    and coalesce(r.status, 'active') = 'active'
  limit 1;
  if v_super_admin_role_id is null then
    raise exception using errcode = '23503', message = 'Active Super Admin role is unavailable.';
  end if;

  insert into public.organization_memberships (
    organization_id, user_id, membership_status, membership_type, is_primary, joined_at, invited_by
  ) values (
    v_organization_id, _tenant_admin_user_id, 'active', 'member', true, now(), _actor_user_id
  );

  insert into public.user_roles (user_id, role_id)
  select _tenant_admin_user_id, v_super_admin_role_id
  where not exists (
    select 1 from public.user_roles ur
    where ur.user_id = _tenant_admin_user_id and ur.role_id = v_super_admin_role_id
  );

  insert into public.user_access_assignments (user_id, organization_id, company_id, site_id)
  values (_tenant_admin_user_id, v_organization_id, null, null);
  insert into public.user_access_assignments (user_id, organization_id, company_id, site_id)
  values (_tenant_admin_user_id, v_organization_id, v_company_id, v_site_id);

  insert into public.organization_modules (organization_id, module_code, enabled)
  select v_organization_id, requested.module_code, true
  from unnest(v_modules) requested(module_code)
  on conflict (organization_id, module_code) do update set enabled = true;

  return jsonb_build_object(
    'organization_id', v_organization_id,
    'company_id', v_company_id,
    'site_id', v_site_id,
    'tenant_admin_user_id', _tenant_admin_user_id
  );
end;
$$;

revoke all on function public.provision_organization_control_plane(
  uuid, uuid, text, text, text, text, text, text, text, text, text[], text, text, text
) from public, anon, authenticated;
grant execute on function public.provision_organization_control_plane(
  uuid, uuid, text, text, text, text, text, text, text, text, text[], text, text, text
) to service_role;
