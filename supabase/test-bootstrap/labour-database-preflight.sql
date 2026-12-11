with expected_tables(table_name, required_columns) as (
  values
    ('labour_wage_rates', array['id','organization_id','labour_worker_id','deployment_id']::text[]),
    ('labour_wage_periods', array['id','organization_id']::text[]),
    ('labour_wage_lines', array['id','wage_period_id','labour_worker_id','deployment_id']::text[]),
    ('labour_workers', array['id','organization_id']::text[]),
    ('labour_deployments', array['id','organization_id','labour_worker_id','work_order_id']::text[]),
    ('labour_attendance', array['id','organization_id','period_id','labour_worker_id','attendance_date']::text[]),
    ('labour_attendance_periods', array['id','organization_id','company_id','site_id']::text[]),
    ('labour_attendance_submission_versions', array['id','organization_id','period_id','submission_version']::text[]),
    ('labour_attendance_submission_version_rows', array['id','submission_version_id','labour_worker_id','deployment_id']::text[]),
    ('labour_contractor_profiles', array['id','organization_id']::text[]),
    ('labour_trades', array['id','organization_id']::text[]),
    ('manpower_work_orders', array['id','organization_id','company_id','site_id']::text[]),
    ('work_orders', array['id','organization_id','company_id','site_id']::text[]),
    ('erp_audit_logs', array['id','organization_id']::text[])
),
expected_functions(signature, purpose) as (
  values
    ('public.bulk_hard_delete_labour_workers_atomic(uuid[],uuid,text,text,text)', 'base hard-delete RPC'),
    ('public.bulk_hard_delete_labour_workers_atomic(uuid[],uuid,uuid,text,text,text)', 'organization-scoped hard-delete RPC'),
    ('public.bulk_update_labour_daily_rates_atomic(uuid[],numeric,date,text,uuid,text,text)', 'base daily-rate RPC'),
    ('public.bulk_update_labour_daily_rates_atomic(uuid,uuid[],numeric,date,text,uuid,text,text)', 'organization-scoped daily-rate RPC'),
    ('public.replace_labour_wage_lines(uuid,jsonb,jsonb,uuid,text,text,text)', 'base wage-line RPC'),
    ('public.replace_labour_wage_lines(uuid,uuid,jsonb,jsonb,uuid,text,text,text)', 'organization-scoped wage-line RPC'),
    ('public.finalize_labour_attendance_dates_atomic(uuid[],date,jsonb)', 'base finalization RPC'),
    ('public.finalize_labour_attendance_dates_atomic(uuid,uuid[],date,jsonb)', 'organization-scoped finalization RPC'),
    ('public.finalize_labour_attendance_period_atomic(uuid,jsonb)', 'base period-finalization RPC'),
    ('public.finalize_labour_attendance_period_atomic(uuid,uuid,jsonb)', 'organization-scoped period-finalization RPC'),
    ('public.transfer_labour_deployment(uuid,uuid,uuid,uuid,uuid,uuid,uuid,text,text,text,text,numeric,date,date,text,uuid,text,text)', 'organization-scoped transfer RPC'),
    ('public.create_labour_attendance_submission_snapshot(uuid,date,jsonb)', 'snapshot RPC'),
    ('public.labour_attendance_date_has_reopen_authority(public.labour_attendance_periods,date)', 'attendance reopen guard'),
    ('public.assert_labour_attendance_date_mutable(uuid,date)', 'attendance mutation guard'),
    ('public.guard_labour_attendance_submitted_date_mutation()', 'attendance trigger function')
),
expected_objects(object_name, object_type, table_name) as (
  values
    ('labour_attendance_period_worker_date_key','constraint','labour_attendance'),
    ('labour_attendance_submitted_date_mutation_guard','trigger','labour_attendance'),
    ('labour_attendance_submission_versions_scope_uidx','index','labour_attendance_submission_versions'),
    ('labour_attendance_submission_versions_current_idx','index','labour_attendance_submission_versions'),
    ('labour_attendance_submission_version_rows_submission_idx','index','labour_attendance_submission_version_rows')
),
table_checks as (
  select
    'table'::text as category,
    t.table_name || '.' || c.column_name as object_name,
    case when r.oid is null then 'MISSING' else 'PRESENT' end as result,
    jsonb_build_object('table_exists', r.oid is not null, 'column_exists', c.column_name is not null) as detail
  from expected_tables t
  cross join lateral unnest(t.required_columns) c(column_name)
  left join pg_class r on r.oid = to_regclass('public.' || t.table_name)
  where r.oid is null
     or not exists (
       select 1 from information_schema.columns ic
       where ic.table_schema = 'public'
         and ic.table_name = t.table_name
         and ic.column_name = c.column_name
     )
),
function_checks as (
  select
    'function'::text as category,
    f.signature as object_name,
    case when p.oid is null then 'MISSING' else 'PRESENT' end as result,
    case when p.oid is null then null else jsonb_build_object(
      'purpose', f.purpose,
      'security_definer', p.prosecdef,
      'identity_arguments', pg_get_function_identity_arguments(p.oid),
      'acl', coalesce(array_to_string(p.proacl, ','), '')
    ) end as detail
  from expected_functions f
  left join pg_proc p on p.oid = to_regprocedure(f.signature)
),
object_checks as (
  select
    'object'::text as category,
    o.object_type || ':' || o.object_name as object_name,
    case
      when o.object_type = 'index' and exists (
        select 1 from pg_class i join pg_index ix on ix.indexrelid = i.oid
        where i.relnamespace = 'public'::regnamespace and i.relkind = 'i'
          and i.relname = o.object_name
          and ix.indrelid = to_regclass('public.' || o.table_name)
      ) then 'PRESENT'
      when o.object_type = 'constraint' and exists (
        select 1 from pg_constraint c
        where c.conname = o.object_name
          and c.conrelid = to_regclass('public.' || o.table_name)
      ) then 'PRESENT'
      when o.object_type = 'trigger' and exists (
        select 1 from pg_trigger t
        where t.tgname = o.object_name
          and t.tgrelid = to_regclass('public.' || o.table_name)
          and not t.tgisinternal
      ) then 'PRESENT'
      else 'MISSING'
    end as result,
    jsonb_build_object('table', o.table_name, 'object_type', o.object_type) as detail
  from expected_objects o
)
select category, object_name, result, detail from table_checks
union all
select category, object_name, result, detail from function_checks
union all
select category, object_name, result, detail from object_checks
order by category, object_name;
