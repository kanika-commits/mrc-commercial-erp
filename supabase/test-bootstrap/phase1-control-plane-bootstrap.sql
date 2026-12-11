-- REVIEW-ONLY CANDIDATE — DO NOT APPLY WHILE THE CLONE REVIEW GATE IS NOT READY
-- Target: separate ERP Clone Local TEST project only.
-- This file intentionally stops before seed data. It is not a substitute for
-- the complete 191-migration chain. Apply only to the separate empty TEST
-- project after the target-identity and review gates in the checklist pass.
--
-- Sources:
--   ACL-inclusive structural reference:
--   /Users/kanikapuri/Documents/siteqube-tenant-clone-checkpoints/mrc-public-schema-with-acl.sql
--   Exact clone definitions:
--   202609090005_siteqube_platform_phase1_bootstrap_compatibility.sql
--   202609070007_tenant_branding.sql
--   202606230002_create_hr_phase1_schema.sql
--   202611260002_provision_organization_control_plane.sql
--
-- Supabase-managed auth and storage schemas are prerequisites and are not
-- created here. No MRC ACLs, business data, credentials, or passwords appear.

begin;

-- Structural control-plane tables, copied only from the snapshot definitions.
create table public.organizations (
  id uuid default gen_random_uuid() not null,
  name text not null,
  code text not null,
  status text default 'active'::text not null,
  created_at timestamptz default now() not null,
  constraint organizations_code_key unique (code),
  constraint organizations_pkey primary key (id)
);

create table public.companies (
  id uuid default gen_random_uuid() not null,
  organization_id uuid not null,
  company_name text not null,
  company_code text,
  status text default 'active'::text not null,
  created_at timestamptz default now() not null,
  constraint companies_pkey primary key (id),
  constraint companies_organization_id_fkey foreign key (organization_id) references public.organizations(id) on delete cascade
);
create unique index companies_org_id_unique on public.companies (organization_id, id);
create index idx_companies_org_name on public.companies (organization_id, company_name);

create table public.sites (
  id uuid default gen_random_uuid() not null,
  organization_id uuid not null,
  company_id uuid,
  site_name text not null,
  site_code text,
  location text,
  state text,
  status text default 'active'::text not null,
  created_at timestamptz default now() not null,
  site_type text,
  constraint sites_pkey primary key (id),
  constraint sites_organization_id_fkey foreign key (organization_id) references public.organizations(id) on delete cascade,
  constraint sites_company_id_fkey foreign key (company_id) references public.companies(id) on delete set null,
  constraint sites_site_type_check check (site_type is null or site_type = any (array['office'::text, 'construction_site'::text, 'commercial_property'::text]))
);
create index idx_sites_org_company on public.sites (organization_id, company_id);
create index idx_sites_org_name on public.sites (organization_id, site_name);
create unique index sites_org_id_unique on public.sites (organization_id, id);
create index sites_site_type_idx on public.sites (organization_id, site_type);

create table public.profiles (
  id uuid not null,
  email text not null,
  full_name text,
  status text default 'active'::text,
  created_at timestamptz default now(),
  constraint profiles_pkey primary key (id)
);

create table public.roles (
  id uuid default gen_random_uuid() not null,
  role_name text not null,
  role_code text not null,
  status text default 'active'::text,
  is_system_role boolean default false,
  created_at timestamptz default now(),
  constraint roles_pkey primary key (id),
  constraint roles_role_code_key unique (role_code)
);

create table public.role_permissions (
  id uuid default gen_random_uuid() not null,
  role_id uuid not null,
  module_code text not null,
  action_code text not null,
  allowed boolean default true,
  created_at timestamptz default now(),
  constraint role_permissions_pkey primary key (id)
);
create index idx_role_permissions_role_module_action on public.role_permissions (role_id, module_code, action_code);

create table public.user_roles (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  role_id uuid not null,
  created_at timestamptz default now(),
  constraint user_roles_pkey primary key (id)
);
create index idx_user_roles_user_id on public.user_roles (user_id);
create index idx_user_roles_user_role on public.user_roles (user_id, role_id);

create table public.user_permissions (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  module_code text not null,
  action_code text not null,
  allowed boolean default true not null,
  created_at timestamptz default now(),
  constraint user_permissions_pkey primary key (id),
  constraint user_permissions_user_id_module_code_action_code_key unique (user_id, module_code, action_code)
);
create index idx_user_permissions_user_id on public.user_permissions (user_id);
create index idx_user_permissions_user_module_action on public.user_permissions (user_id, module_code, action_code);

create table public.user_access_assignments (
  id uuid default gen_random_uuid() not null,
  user_id uuid not null,
  company_id uuid,
  site_id uuid,
  created_at timestamptz default now(),
  organization_id uuid,
  constraint user_access_assignments_pkey primary key (id)
);
create index idx_user_access_assignments_user_company_site on public.user_access_assignments (user_id, company_id, site_id);
create index idx_user_access_assignments_user_id on public.user_access_assignments (user_id);
create unique index user_access_assignments_unique on public.user_access_assignments (user_id, company_id, site_id);

create table public.erp_module_groups (
  id uuid default gen_random_uuid() not null,
  module_code text not null,
  module_name text not null,
  route text not null,
  sort_order integer,
  status text default 'active'::text,
  constraint erp_module_groups_pkey primary key (id),
  constraint erp_module_groups_module_code_key unique (module_code)
);

create table public.erp_modules (
  id uuid default gen_random_uuid() not null,
  module_group text not null,
  module_code text not null,
  module_name text not null,
  route text not null,
  sort_order integer default 0,
  status text default 'active'::text,
  created_at timestamptz default now(),
  constraint erp_modules_pkey primary key (id),
  constraint erp_modules_module_code_key unique (module_code)
);

-- The Phase 1 control-plane modules are source-backed and are intentionally
-- the only catalog rows seeded by this bootstrap.  Organization entitlements
-- remain separate and are created only by provisioning/assignment flows.
insert into public.erp_modules
  (module_group, module_code, module_name, route, sort_order, status)
values
  ('settings', 'companies', 'Companies', '/companies', 1, 'active'),
  ('settings', 'sites', 'Sites', '/sites', 2, 'active'),
  ('administration', 'users', 'Users', '/admin/users', 3, 'active');

-- These definitions are copied from 202606230002_create_hr_phase1_schema.sql.
create table public.hr_departments (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null,
  department_name text not null, department_code text, status text not null default 'active',
  created_at timestamptz not null default now(), updated_at timestamptz,
  unique (organization_id, department_name)
);
create table public.hr_designations (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null,
  department_id uuid references public.hr_departments(id) on delete set null,
  designation_name text not null, designation_code text, status text not null default 'active',
  created_at timestamptz not null default now(), updated_at timestamptz,
  unique (organization_id, designation_name)
);
create table public.hr_employees (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null,
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid references public.sites(id) on delete set null,
  employee_code text not null, employee_name text not null, email text, phone text,
  department_id uuid references public.hr_departments(id) on delete set null,
  designation_id uuid references public.hr_designations(id) on delete set null,
  reporting_manager_id uuid references public.hr_employees(id) on delete set null,
  date_of_joining date, employment_type text, status text not null default 'active',
  created_by uuid, created_by_name text, created_by_email text,
  created_at timestamptz not null default now(), updated_by uuid, updated_by_name text,
  updated_by_email text, updated_at timestamptz,
  check (reporting_manager_id is null or reporting_manager_id <> id),
  unique (organization_id, employee_code)
);

-- Exact Phase 1 compatibility tables from 202609090005.
create table public.organization_memberships (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  membership_status text not null default 'active' check (membership_status in ('invited', 'active', 'suspended', 'revoked')),
  membership_type text, is_primary boolean not null default false, joined_at timestamptz,
  invited_by uuid references auth.users(id) on delete set null, created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), constraint organization_memberships_org_user_unique unique (organization_id, user_id)
);
create index organization_memberships_user_idx on public.organization_memberships (user_id, membership_status);
create index organization_memberships_org_idx on public.organization_memberships (organization_id, membership_status);

create table public.organization_modules (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  module_code text not null, enabled boolean not null default true, created_at timestamptz not null default now(),
  constraint organization_modules_org_module_unique unique (organization_id, module_code)
);
create index organization_modules_org_enabled_idx on public.organization_modules (organization_id, enabled, module_code);

create table public.organization_domains (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  hostname text, slug text, is_primary boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'active', 'disabled')),
  verified_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  constraint organization_domains_identifier_required check (hostname is not null or slug is not null)
);
create unique index organization_domains_hostname_unique on public.organization_domains (hostname) where hostname is not null;
create unique index organization_domains_slug_unique on public.organization_domains (slug) where slug is not null;
create index organization_domains_org_idx on public.organization_domains (organization_id, status);

create table public.organization_branding (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null unique references public.organizations(id) on delete cascade,
  organization_name text not null, logo_path text,
  primary_color text check (primary_color is null or primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  secondary_color text check (secondary_color is null or secondary_color ~ '^#[0-9A-Fa-f]{6}$'),
  login_tagline text, updated_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index organization_branding_organization_id_idx on public.organization_branding (organization_id);

-- Deny direct application-table access. The service role is the only proven
-- access path in this Phase 1 candidate. Auth remains managed by Supabase.
do $$ declare t text; begin
  foreach t in array array['organizations','companies','sites','profiles','roles','role_permissions','user_roles','user_permissions','user_access_assignments','erp_module_groups','erp_modules','hr_departments','hr_designations','hr_employees','organization_memberships','organization_modules','organization_domains','organization_branding'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

-- Exact provisioning function from 202611260002. Slugs are owned by
-- organization_domains; the tenant resolver uses that mapping for context.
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

commit;
