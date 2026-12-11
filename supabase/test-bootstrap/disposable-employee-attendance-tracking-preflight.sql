-- READ-ONLY clone preflight for 202612030005_disposable_employee_attendance_tracking.sql.
-- Run only after the SQL editor connection is visibly the isolated clone
-- kcuksdrqyfpklgiepwsd. This query performs no writes.
with required_tables(v_table_name) as (
  values
    ('employee_attendance_periods'),
    ('employee_attendance_daily_submissions'),
    ('employee_attendance')
),
required_columns(v_table_name, v_column_name) as (
  values
    ('employee_attendance_periods','id'), ('employee_attendance_periods','organization_id'), ('employee_attendance_periods','company_id'), ('employee_attendance_periods','site_id'),
    ('employee_attendance_daily_submissions','id'), ('employee_attendance_daily_submissions','organization_id'), ('employee_attendance_daily_submissions','company_id'), ('employee_attendance_daily_submissions','site_id'), ('employee_attendance_daily_submissions','period_id'),
    ('employee_attendance','id'), ('employee_attendance','organization_id'), ('employee_attendance','company_id'), ('employee_attendance','site_id'), ('employee_attendance','period_id'), ('employee_attendance','employee_id')
),
required_manifest_columns(v_column_name) as (
  values ('run_id'), ('organization_id'), ('table_name'), ('record_id'), ('ownership_strategy'), ('ownership_column'), ('parent_table_name'), ('parent_id'), ('parent_fk_column')
),
checks as (
  select 'target_org_marker' check_name,
    exists (select 1 from public.organizations where id = 'd680fe7c-091f-4c3a-aa3f-4a1dd6afa145'::uuid and is_disposable_test = true and disposable_test_status = 'active' and disposable_test_run_id = 'run_RUNTIME_PAIR_20261202') passed,
    'G must be an active disposable organization for the exact run' details
  union all
  select 'required_tables', not exists (select 1 from required_tables rt where to_regclass(format('public.%I', rt.v_table_name)) is null), 'all three attendance tables must exist'
  union all
  select 'required_columns', not exists (select 1 from required_columns rc where not exists (select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=rc.v_table_name and c.column_name=rc.v_column_name)), 'all required attendance columns must exist'
  union all
  select 'manifest_columns', not exists (select 1 from required_manifest_columns mc where not exists (select 1 from information_schema.columns c where c.table_schema='public' and c.table_name='disposable_hr_labour_test_records' and c.column_name=mc.v_column_name)), 'manifest columns must exist'
  union all
  select 'manifest_unique_key', exists (
    select 1 from pg_index ix join pg_class rel on rel.oid=ix.indrelid join pg_namespace ns on ns.oid=rel.relnamespace
    where ns.nspname='public' and rel.relname='disposable_hr_labour_test_records' and ix.indisunique
      and (select string_agg(att.attname, ',' order by k.ordinality) from unnest(ix.indkey) with ordinality k(attnum,ordinality) join pg_attribute att on att.attrelid=ix.indrelid and att.attnum=k.attnum)='run_id,organization_id,table_name,record_id'
  ), 'exact manifest uniqueness is required'
  union all
  select 'tracker_function', to_regprocedure('public.track_disposable_hr_labour_transaction()') is not null, 'existing server-side tracker function is required'
  union all
  select 'tracker_service_role_only',
    coalesce((select has_function_privilege('service_role','public.track_disposable_hr_labour_transaction()','execute')),false)
      and not coalesce((select has_function_privilege('anon','public.track_disposable_hr_labour_transaction()','execute')),false)
      and not coalesce((select has_function_privilege('authenticated','public.track_disposable_hr_labour_transaction()','execute')),false)
      and not exists (
        select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
        where n.nspname='public' and p.oid='public.track_disposable_hr_labour_transaction()'::regprocedure and acl.grantee=0 and acl.privilege_type='EXECUTE'
      ),
    'tracker execution must be service-role-only'
  union all
  select 'existing_trigger_replacement_safe', not exists (
    select 1 from pg_trigger tr join pg_class rel on rel.oid=tr.tgrelid join pg_namespace ns on ns.oid=rel.relnamespace join pg_proc p on p.oid=tr.tgfoid
    where ns.nspname='public' and rel.relname in ('employee_attendance_periods','employee_attendance_daily_submissions','employee_attendance')
      and tr.tgname='trg_track_disposable_employee_attendance' and not tr.tgisinternal
      and p.oid::regprocedure::text <> 'public.track_disposable_hr_labour_transaction()'
  ), 'existing named triggers may be absent or owned by the expected tracker only'
)
select check_name, passed, details from checks order by check_name;
