# Phase 1 TEST-only apply checklist

Status: **review-only; ready for manual application after target verification**.

## Target identity check

Before any SQL Editor action, confirm the dashboard project name is `ERP Clone Local` and its project reference is the previously verified TEST reference, distinct from MRC. Do not paste or print keys, URLs, passwords, or connection strings. Do not use the MRC project reference.

## Apply order after review

1. Review the final `phase1-control-plane-bootstrap.sql`; the hostname slug is sourced from `organization_domains.slug` and the exact provisioning function is included.
2. Run the bootstrap once in the empty TEST project SQL Editor.
3. Create two synthetic Auth users through managed Auth: Platform Owner and tenant Super Admin. Do not put credentials in SQL.
4. Replace only the UUID placeholders in `phase1-synthetic-user-seed.sql.template` and run it in the same TEST project.
5. Start the local app with `Host: localhost` and test `/login`, `/api/branding`, `/api/admin/bootstrap`, and the create-organization flow.

## Read-only verification queries

```sql
select to_regclass('public.organizations'), to_regclass('public.organization_domains'),
       to_regclass('public.organization_memberships'), to_regclass('public.organization_modules'),
       to_regclass('public.organization_branding');

select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'organizations'
order by ordinal_position;

select hostname, organization_id, status, slug
from public.organization_domains where hostname = 'localhost';

select o.id, o.name, o.status, b.organization_name
from public.organizations o
left join public.organization_branding b on b.organization_id = o.id
where o.code = 'LOCALTEST';

select c.relname, c.relrowsecurity
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('organizations','companies','sites','profiles','roles','user_roles',
    'user_access_assignments','organization_domains','organization_memberships',
    'organization_modules','organization_branding');

select routine_name, routine_schema, data_type
from information_schema.routines
where routine_schema = 'public'
  and routine_name = 'provision_organization_control_plane';
```

The candidate does not initialize ERP modules or business tables. Those require separate schema packages after this control-plane test succeeds.
