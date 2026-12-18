-- Run against Preview only after both migrations commit.
select to_regclass('public.hr_employee_user_links') as employee_links_table;
select relrowsecurity, relforcerowsecurity
from pg_class
where oid = 'public.hr_employee_user_links'::regclass;
select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'hr_employee_user_links'
order by grantee, privilege_type;

select encode(digest(pg_get_functiondef(p.oid), 'sha256'), 'hex') as po_rpc_hash,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute
from pg_proc p
where p.oid = to_regprocedure('public.create_procurement_purchase_order_draft_atomic(text,uuid,uuid,uuid,uuid,jsonb,uuid,text,jsonb,jsonb,jsonb)');

select version, name
from supabase_migrations.schema_migrations
where version in ('202612180002', '202609100006')
order by version;
