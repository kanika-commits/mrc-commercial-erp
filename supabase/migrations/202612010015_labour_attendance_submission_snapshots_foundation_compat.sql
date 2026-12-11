begin;

-- Clone-only replacement for 202608140001.
-- Snapshot tables and RPC are server-owned; no browser grants or catalog writes.
create extension if not exists pgcrypto;

do $$
declare required_table text;
begin
  foreach required_table in array array[
    'organizations','companies','sites','labour_attendance_periods',
    'labour_contractor_profiles','labour_workers','labour_deployments',
    'labour_attendance'
  ] loop
    if to_regclass('public.' || required_table) is null then
      raise exception 'Missing Labour snapshot prerequisite: public.%', required_table;
    end if;
  end loop;
end $$;

do $$
declare required_table text;
begin
  foreach required_table in array array[
    'labour_attendance_submission_versions',
    'labour_attendance_submission_version_rows'
  ] loop
    if to_regclass('public.' || required_table) is not null
       and not exists (
         select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relname = required_table
           and c.relkind in ('r','p')
       ) then
      raise exception 'public.% is not a table or partitioned table', required_table;
    end if;
  end loop;
end $$;

create table if not exists public.labour_attendance_submission_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  company_id uuid not null references public.companies(id),
  site_id uuid not null references public.sites(id),
  contractor_profile_id uuid references public.labour_contractor_profiles(id),
  period_id uuid not null references public.labour_attendance_periods(id) on delete restrict,
  attendance_date date not null,
  submission_version integer not null check (submission_version > 0),
  status text not null default 'submitted' check (status in ('submitted','reopened','superseded')),
  submitted_by uuid,
  submitted_by_name text,
  submitted_by_email text,
  submitted_at timestamptz not null,
  eligible_worker_count integer not null default 0,
  present_count integer not null default 0,
  absent_count integer not null default 0,
  half_day_count integer not null default 0,
  incomplete_count integer not null default 0,
  overtime_minutes_total integer not null default 0,
  bonus_minutes_total integer not null default 0,
  created_at timestamptz not null default now(),
  unique (period_id, attendance_date, submission_version)
);

create table if not exists public.labour_attendance_submission_version_rows (
  id uuid primary key default gen_random_uuid(),
  submission_version_id uuid not null references public.labour_attendance_submission_versions(id) on delete restrict,
  labour_worker_id uuid references public.labour_workers(id),
  deployment_id uuid references public.labour_deployments(id),
  labour_code_snapshot text not null,
  worker_name_snapshot text not null,
  contractor_name_snapshot text,
  trade_snapshot text,
  commercial_model_snapshot text,
  first_half_present boolean,
  second_half_present boolean,
  derived_status text not null check (derived_status in ('present','absent','half_day','incomplete')),
  overtime_minutes integer not null default 0,
  approved_overtime_minutes integer not null default 0,
  bonus_minutes integer not null default 0,
  remarks text,
  source text,
  created_at timestamptz not null default now()
);

do $$
declare missing_columns text;
begin
  select string_agg(table_name || '.' || required_column, ', ' order by table_name, required_column)
    into missing_columns
  from (values
    ('labour_attendance_submission_versions','organization_id'),
    ('labour_attendance_submission_versions','period_id'),
    ('labour_attendance_submission_versions','submission_version'),
    ('labour_attendance_submission_version_rows','submission_version_id'),
    ('labour_attendance_submission_version_rows','labour_worker_id'),
    ('labour_attendance_submission_version_rows','deployment_id')
  ) required(table_name, required_column)
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public'
      and c.table_name = required.table_name
      and c.column_name = required.required_column
  );
  if missing_columns is not null then
    raise exception 'Incompatible Labour snapshot tables; missing columns: %', missing_columns;
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from public.labour_attendance_submission_versions
    where organization_id is null or company_id is null or site_id is null
       or period_id is null or submission_version is null
  ) then
    raise exception 'Labour snapshot versions contain NULL ownership/version fields';
  end if;
  if exists (
    select 1 from public.labour_attendance_submission_version_rows
    where submission_version_id is null or labour_code_snapshot is null
       or worker_name_snapshot is null or derived_status is null
  ) then
    raise exception 'Labour snapshot rows contain NULL required fields';
  end if;
end $$;

create unique index if not exists labour_attendance_submission_versions_scope_uidx
  on public.labour_attendance_submission_versions (period_id, attendance_date, submission_version);
create index if not exists labour_attendance_submission_versions_current_idx
  on public.labour_attendance_submission_versions
    (period_id, attendance_date, status, submission_version desc);
create index if not exists labour_attendance_submission_version_rows_submission_idx
  on public.labour_attendance_submission_version_rows (submission_version_id);

alter table public.labour_attendance_submission_versions enable row level security;
alter table public.labour_attendance_submission_version_rows enable row level security;
revoke all on table public.labour_attendance_submission_versions, public.labour_attendance_submission_version_rows from public, anon, authenticated;
grant select, insert on table public.labour_attendance_submission_versions to service_role;
grant select, insert on table public.labour_attendance_submission_version_rows to service_role;

create or replace function public.create_labour_attendance_submission_snapshot(
  p_period_id uuid,
  p_attendance_date date,
  p_actor jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period public.labour_attendance_periods%rowtype;
  v_actor_id uuid := nullif(p_actor->>'user_id', '')::uuid;
  v_actor_name text := nullif(p_actor->>'name', '');
  v_actor_email text := nullif(p_actor->>'email', '');
  v_version integer;
  v_snapshot_id uuid;
  v_rows integer := 0;
  v_present integer := 0;
  v_absent integer := 0;
  v_half_day integer := 0;
  v_incomplete integer := 0;
  v_ot integer := 0;
  v_bonus integer := 0;
begin
  if v_actor_id is null then raise exception 'Authenticated actor is required.'; end if;
  select * into v_period from public.labour_attendance_periods where id = p_period_id for update;
  if not found then raise exception 'Attendance period not found.'; end if;
  if coalesce(v_period.summary->'date_statuses'->p_attendance_date::text->>'status', v_period.status) not in ('draft','reopened') then
    raise exception 'Only draft or reopened attendance can be submitted.';
  end if;

  select coalesce(max(submission_version), 0) + 1 into v_version
  from public.labour_attendance_submission_versions
  where period_id = p_period_id and attendance_date = p_attendance_date;

  with eligible as (
    select d.*, w.labour_code, w.worker_name, w.created_at as worker_created_at,
      w.date_of_joining, w.date_of_exit,
      coalesce(v.vendor_name, cp.contractor_code) as contractor_name,
      coalesce(t.trade_name, d.trade) as trade_name,
      a.first_half_present, a.second_half_present, a.overtime_minutes,
      a.approved_overtime_minutes, a.bonus_minutes, a.remarks, a.source
    from public.labour_deployments d
    join public.labour_workers w on w.id = d.labour_worker_id
    left join public.labour_contractor_profiles cp on cp.id = d.contractor_profile_id
    left join public.vendors v on v.id = cp.vendor_id
    left join public.labour_trades t on t.id = d.labour_trade_id
    left join public.labour_attendance a
      on a.labour_worker_id = d.labour_worker_id
     and a.attendance_date = p_attendance_date
     and a.period_id = p_period_id
    where d.organization_id = v_period.organization_id
      and d.company_id = v_period.company_id
      and d.site_id = v_period.site_id
      and (v_period.contractor_profile_id is null or d.contractor_profile_id = v_period.contractor_profile_id)
      and d.status in ('active','ended')
      and d.effective_from <= p_attendance_date
      and (d.effective_to is null or d.effective_to >= p_attendance_date)
      and (w.created_at at time zone 'Asia/Kolkata')::date <= p_attendance_date
      and (w.date_of_joining is null or w.date_of_joining <= p_attendance_date)
      and (w.date_of_exit is null or w.date_of_exit >= p_attendance_date)
  ), checked as (
    select *, case
      when first_half_present is null or second_half_present is null then 'incomplete'
      when first_half_present and second_half_present then 'present'
      when not first_half_present and not second_half_present then 'absent'
      else 'half_day' end as derived_status
    from eligible
  )
  select count(*), count(*) filter (where derived_status = 'present'),
    count(*) filter (where derived_status = 'absent'),
    count(*) filter (where derived_status = 'half_day'),
    count(*) filter (where derived_status = 'incomplete'),
    coalesce(sum(coalesce(overtime_minutes, approved_overtime_minutes, 0)), 0),
    coalesce(sum(coalesce(bonus_minutes, 0)), 0)
  into v_rows, v_present, v_absent, v_half_day, v_incomplete, v_ot, v_bonus
  from checked;
  if v_incomplete > 0 then raise exception 'Attendance is incomplete for % labourers.', v_incomplete; end if;

  insert into public.labour_attendance_submission_versions (
    organization_id, company_id, site_id, contractor_profile_id, period_id,
    attendance_date, submission_version, submitted_by, submitted_by_name,
    submitted_by_email, submitted_at, eligible_worker_count, present_count,
    absent_count, half_day_count, incomplete_count, overtime_minutes_total,
    bonus_minutes_total
  ) values (
    v_period.organization_id, v_period.company_id, v_period.site_id,
    v_period.contractor_profile_id, p_period_id, p_attendance_date, v_version,
    v_actor_id, v_actor_name, v_actor_email, now(), v_rows, v_present,
    v_absent, v_half_day, v_incomplete, v_ot, v_bonus
  ) returning id into v_snapshot_id;

  insert into public.labour_attendance_submission_version_rows (
    submission_version_id, labour_worker_id, deployment_id, labour_code_snapshot,
    worker_name_snapshot, contractor_name_snapshot, trade_snapshot,
    commercial_model_snapshot, first_half_present, second_half_present,
    derived_status, overtime_minutes, approved_overtime_minutes, bonus_minutes,
    remarks, source
  )
  select v_snapshot_id, labour_worker_id, id, labour_code, worker_name,
    contractor_name, trade_name, commercial_model, first_half_present,
    second_half_present, derived_status, coalesce(overtime_minutes,0),
    coalesce(approved_overtime_minutes,0), coalesce(bonus_minutes,0), remarks, source
  from (
    select d.*, w.labour_code, w.worker_name, w.created_at as worker_created_at,
      w.date_of_joining, w.date_of_exit,
      coalesce(v.vendor_name, cp.contractor_code) as contractor_name,
      coalesce(t.trade_name, d.trade) as trade_name,
      a.first_half_present, a.second_half_present, a.overtime_minutes,
      a.approved_overtime_minutes, a.bonus_minutes, a.remarks, a.source,
      case
        when a.first_half_present is null or a.second_half_present is null then 'incomplete'
        when a.first_half_present and a.second_half_present then 'present'
        when not a.first_half_present and not a.second_half_present then 'absent'
        else 'half_day' end as derived_status
    from public.labour_deployments d
    join public.labour_workers w on w.id = d.labour_worker_id
    left join public.labour_contractor_profiles cp on cp.id = d.contractor_profile_id
    left join public.vendors v on v.id = cp.vendor_id
    left join public.labour_trades t on t.id = d.labour_trade_id
    left join public.labour_attendance a
      on a.labour_worker_id = d.labour_worker_id
     and a.attendance_date = p_attendance_date
     and a.period_id = p_period_id
    where d.organization_id = v_period.organization_id
      and d.company_id = v_period.company_id
      and d.site_id = v_period.site_id
      and (v_period.contractor_profile_id is null or d.contractor_profile_id = v_period.contractor_profile_id)
      and d.status in ('active','ended')
      and d.effective_from <= p_attendance_date
      and (d.effective_to is null or d.effective_to >= p_attendance_date)
      and (w.created_at at time zone 'Asia/Kolkata')::date <= p_attendance_date
      and (w.date_of_joining is null or w.date_of_joining <= p_attendance_date)
      and (w.date_of_exit is null or w.date_of_exit >= p_attendance_date)
  ) eligible_rows;

  update public.labour_attendance_periods
  set summary = jsonb_set(
    coalesce(v_period.summary,'{}'::jsonb),
    array['date_statuses', p_attendance_date::text],
    coalesce(v_period.summary->'date_statuses'->p_attendance_date::text,'{}'::jsonb)
      || jsonb_build_object('status','submitted','submitted_at',now(),
        'submitted_by',v_actor_id,'submitted_by_name',v_actor_name,
        'submitted_by_email',v_actor_email), true),
    submitted_by = v_actor_id, submitted_by_name = v_actor_name,
    submitted_by_email = v_actor_email, submitted_at = now(), updated_at = now()
  where id = p_period_id;

  return jsonb_build_object(
    'submission_id', v_snapshot_id,
    'submission_version', v_version,
    'eligible_worker_count', v_rows,
    'present_count', v_present,
    'absent_count', v_absent,
    'half_day_count', v_half_day,
    'incomplete_count', v_incomplete,
    'overtime_minutes_total', v_ot,
    'bonus_minutes_total', v_bonus
  );
end;
$$;

revoke all on function public.create_labour_attendance_submission_snapshot(uuid,date,jsonb) from public, anon, authenticated;
grant execute on function public.create_labour_attendance_submission_snapshot(uuid,date,jsonb) to service_role;

commit;
