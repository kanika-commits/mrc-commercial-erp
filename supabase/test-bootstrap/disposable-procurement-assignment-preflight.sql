-- READ-ONLY preflight. Run only in the verified clone project.
-- It does not alter the manifest, assignments, triggers, or cleanup state.

with current_constraint as (
  select
    c.oid,
    c.conname,
    pg_get_constraintdef(c.oid) as definition
  from pg_catalog.pg_constraint c
  where c.conrelid = 'public.disposable_procurement_test_records'::regclass
    and c.conname = 'disposable_procurement_test_records_table_check'
    and c.contype = 'c'
),
allowed_values as (
  select distinct m[1] as table_name
  from current_constraint cc
  cross join lateral regexp_matches(cc.definition, $$'([^']*)'$$, 'g') as matches(m)
),
manifest_values as (
  select table_name, count(*) as row_count
  from public.disposable_procurement_test_records
  group by table_name
)
select
  cc.conname,
  cc.definition,
  mv.table_name,
  mv.row_count,
  (mv.table_name = 'organization_modules' or av.table_name is not null) as accepted_by_revised_constraint
from current_constraint cc
cross join manifest_values mv
left join allowed_values av on av.table_name = mv.table_name
order by mv.table_name;

-- Required pass/fail summary. Expected: one constraint row, zero rows in
-- invalid_current_values, and organization_modules listed as the only new
-- value required by the revision.
with current_constraint as (
  select pg_get_constraintdef(c.oid) as definition
  from pg_catalog.pg_constraint c
  where c.conrelid = 'public.disposable_procurement_test_records'::regclass
    and c.conname = 'disposable_procurement_test_records_table_check'
    and c.contype = 'c'
),
allowed_values as (
  select distinct m[1] as table_name
  from current_constraint cc
  cross join lateral regexp_matches(cc.definition, $$'([^']*)'$$, 'g') as matches(m)
)
select
  (select count(*) from current_constraint) = 1 as existing_constraint_present,
  count(*) filter (where av.table_name is null and r.table_name <> 'organization_modules') as invalid_current_value_count,
  count(*) filter (where r.table_name = 'organization_modules') as assignment_value_count,
  count(*) as manifest_row_count
from public.disposable_procurement_test_records r
left join allowed_values av on av.table_name = r.table_name;

-- The failed migration was transactional. These objects must still be absent
-- before retry; if either is present, stop and inspect rather than rerun.
select
  to_regclass('public.organization_modules') is not null as organization_modules_present,
  to_regprocedure('public.cleanup_disposable_procurement_assignment_rows(uuid,text)') is null as assignment_cleanup_absent,
  not exists (
    select 1
    from pg_catalog.pg_constraint c
    where c.conrelid = 'public.disposable_procurement_test_records'::regclass
      and c.conname = 'disposable_procurement_test_records_table_check'
      and pg_get_constraintdef(c.oid) ~ $$organization_modules$$
  ) as assignment_value_not_yet_in_current_constraint,
  not exists (
    select 1
    from pg_catalog.pg_trigger t
    where t.tgname = 'trg_track_disposable_procurement_assignment_row'
      and t.tgrelid = 'public.organization_modules'::regclass
      and not t.tgisinternal
  ) as assignment_trigger_absent;
