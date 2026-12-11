-- READ-ONLY PREFLIGHT — ERP Clone Local only; do not apply as a migration.
-- Confirm the Supabase dashboard project ref is kcuksdrqyfpklgiepwsd before
-- running this in SQL Editor. This script performs no writes.

select current_database() as database_name,
       current_user as database_role,
       'kcuksdrqyfpklgiepwsd' as expected_project_ref;

with required_tables(table_name) as (
  values
    ('organizations'), ('profiles'), ('roles'), ('user_roles'),
    ('erp_audit_logs'), ('organization_storage_configurations')
),
missing as (
  select table_name
  from required_tables
  where to_regclass('public.' || table_name) is null
)
select case when exists (select 1 from missing)
  then 'FAIL: missing required table(s): ' || string_agg(table_name, ', ')
  else 'PASS: required tables exist' end as result
from missing;

select table_name, column_name
from information_schema.columns
where table_schema = 'public'
  and ((table_name = 'roles' and column_name in ('id', 'role_code', 'organization_id', 'status'))
    or (table_name = 'user_roles' and column_name in ('user_id', 'role_id', 'organization_id'))
    or (table_name = 'organization_storage_configurations' and column_name in ('organization_id', 'provider', 'secret_ref', 'drive_root_id', 'verification_status')))
order by table_name, column_name;

select id, name, code, status
from public.organizations
where id = 'fa23140f-0d8c-47aa-aedb-569e2d813c6c'::uuid
   or code in ('LOCALTEST', 'MRCG')
order by code;

select r.role_code, r.status, r.organization_id,
       count(ur.user_id) as assigned_user_count
from public.roles r
left join public.user_roles ur on ur.role_id = r.id
where r.role_code in ('platform_owner', 'super_admin')
group by r.role_code, r.status, r.organization_id
order by r.role_code, r.organization_id nulls first;

select routine_name, routine_schema, security_type
from information_schema.routines
where routine_schema = 'public'
  and routine_name in (
    'store_organization_google_oauth_credential',
    'load_organization_google_oauth_credential',
    'update_organization_google_oauth_credential',
    'revoke_organization_google_oauth_credential'
  )
order by routine_name;

select to_regnamespace('vault') as vault_schema,
       to_regclass('vault.secrets') as vault_secrets,
       to_regclass('vault.decrypted_secrets') as vault_decrypted_secrets;

select provider, verification_status, drive_root_id,
       (secret_ref is not null) as has_secret_reference
from public.organization_storage_configurations
where organization_id = 'fa23140f-0d8c-47aa-aedb-569e2d813c6c'::uuid;
