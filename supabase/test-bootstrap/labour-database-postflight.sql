with expected_functions(signature, purpose) as (
  values
    ('public.create_labour_attendance_submission_snapshot(uuid,date,jsonb)', 'snapshot RPC'),
    ('public.finalize_labour_attendance_dates_atomic(uuid,uuid[],date,jsonb)', 'organization-scoped finalization RPC'),
    ('public.finalize_labour_attendance_period_atomic(uuid,uuid,jsonb)', 'organization-scoped period-finalization RPC'),
    ('public.labour_attendance_date_has_reopen_authority(public.labour_attendance_periods,date)', 'attendance reopen guard'),
    ('public.assert_labour_attendance_date_mutable(uuid,date)', 'attendance mutation guard'),
    ('public.guard_labour_attendance_submitted_date_mutation()', 'attendance trigger function'),
    ('public.bulk_hard_delete_labour_workers_atomic(uuid[],uuid,uuid,text,text,text)', 'organization-scoped hard-delete RPC'),
    ('public.transfer_labour_deployment(uuid,uuid,uuid,uuid,uuid,uuid,uuid,text,text,text,text,numeric,date,date,text,uuid,text,text)', 'organization-scoped transfer RPC'),
    ('public.replace_labour_wage_lines(uuid,uuid,jsonb,jsonb,uuid,text,text)', 'organization-scoped wage-line RPC'),
    ('public.bulk_update_labour_daily_rates_atomic(uuid,uuid[],numeric,date,text,uuid,text,text)', 'organization-scoped daily-rate RPC')
),
table_checks as (
  select object_name,
    case when to_regclass('public.' || object_name) is not null then 'PRESENT' else 'MISSING' end as result
  from (values
    ('labour_wage_rates'),
    ('labour_wage_periods'),
    ('labour_wage_lines'),
    ('credit_notes'),
    ('credit_note_documents'),
    ('credit_note_rejections'),
    ('credit_note_audit')
  ) expected(object_name)
),
function_checks as (
  select
    f.signature,
    case when p.oid is null then 'MISSING' else 'PRESENT' end as result,
    case when p.oid is null then null else jsonb_build_object(
      'purpose', f.purpose,
      'security_definer', p.prosecdef,
      'identity_arguments', pg_get_function_identity_arguments(p.oid),
      'service_role_execute', has_function_privilege('service_role', p.oid, 'EXECUTE'),
      'public_execute', exists (
        select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where a.grantee = 0 and a.privilege_type = 'EXECUTE'
      ),
      'anon_execute', has_function_privilege('anon', p.oid, 'EXECUTE'),
      'authenticated_execute', has_function_privilege('authenticated', p.oid, 'EXECUTE')
    ) end as detail
  from expected_functions f
  left join pg_proc p on p.oid = to_regprocedure(f.signature)
),
object_checks as (
  select 'labour_attendance_period_worker_date_key' as object_name,
    case when exists (
      select 1 from pg_constraint c
      where c.conrelid = 'public.labour_attendance'::regclass
        and c.conname = 'labour_attendance_period_worker_date_key'
    ) then 'PRESENT' else 'MISSING' end as result
  union all
  select 'labour_attendance_submitted_date_mutation_guard',
    case when exists (
      select 1 from pg_trigger t
      where t.tgrelid = 'public.labour_attendance'::regclass
        and t.tgname = 'labour_attendance_submitted_date_mutation_guard'
        and not t.tgisinternal
    ) then 'PRESENT' else 'MISSING' end
),
vendor_acl as (
  select
    'vendor_audit_logs_acl' as object_name,
    case
      when c.oid is null then 'MISSING'
      when not c.relrowsecurity then 'MISSING'
      when has_table_privilege('service_role','public.vendor_audit_logs','SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
       and not has_table_privilege('anon','public.vendor_audit_logs','SELECT')
       and not has_table_privilege('authenticated','public.vendor_audit_logs','SELECT')
        then 'PRESENT'
      else 'MISSING'
    end as result
  from (select to_regclass('public.vendor_audit_logs') as oid) x
  left join pg_class c on c.oid = x.oid
)
select 'table' as category, object_name, result, null::jsonb as detail from table_checks
union all
select 'function' as category, signature as object_name, result, detail from function_checks
union all
select 'object', object_name, result, null::jsonb from object_checks
union all
select 'vendor_acl', object_name, result, null::jsonb from vendor_acl
order by category, object_name;
