-- Forward-only replacement for 202611250003.
-- Adds organization-scoped Labour RPC wrappers and keeps all legacy implementations private.

begin;

do $$
begin
  if to_regprocedure('public.replace_labour_wage_lines(uuid,jsonb,jsonb,uuid,text,text)') is null then
    raise exception 'Required base function replace_labour_wage_lines(uuid,jsonb,jsonb,uuid,text,text) is missing.';
  end if;
  if to_regprocedure('public.bulk_update_labour_daily_rates_atomic(uuid[],numeric,date,text,uuid,text,text)') is null then
    raise exception 'Required base function bulk_update_labour_daily_rates_atomic(uuid[],numeric,date,text,uuid,text,text) is missing.';
  end if;
  if to_regprocedure('public.finalize_labour_attendance_dates_atomic(uuid[],date,jsonb)') is null then
    raise exception 'Required base function finalize_labour_attendance_dates_atomic(uuid[],date,jsonb) is missing.';
  end if;
  if to_regprocedure('public.finalize_labour_attendance_period_atomic(uuid,jsonb)') is null then
    raise exception 'Required base function finalize_labour_attendance_period_atomic(uuid,jsonb) is missing.';
  end if;
end;
$$;

alter function public.replace_labour_wage_lines(uuid, jsonb, jsonb, uuid, text, text)
  rename to replace_labour_wage_lines_unscoped_legacy;

create or replace function public.replace_labour_wage_lines(
  p_organization_id uuid,
  p_wage_period_id uuid,
  p_lines jsonb,
  p_summary jsonb,
  p_actor_id uuid,
  p_actor_name text,
  p_actor_email text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period public.labour_wage_periods%rowtype;
begin
  select * into v_period
  from public.labour_wage_periods
  where id = p_wage_period_id
    and organization_id = p_organization_id
  for update;
  if not found then raise exception 'Wage period is outside the verified organization.'; end if;

  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_lines, '[]'::jsonb)) as line(labour_worker_id uuid, deployment_id uuid, wage_rate_id uuid)
    left join public.labour_workers worker on worker.id = line.labour_worker_id
    left join public.labour_deployments deployment on deployment.id = line.deployment_id
    left join public.labour_wage_rates rate on rate.id = line.wage_rate_id
    where (line.labour_worker_id is not null and (worker.id is null or worker.organization_id <> p_organization_id))
       or (line.deployment_id is not null and (deployment.id is null or deployment.organization_id <> p_organization_id))
       or (line.wage_rate_id is not null and (rate.id is null or rate.organization_id <> p_organization_id))
  ) then
    raise exception 'Wage line references are outside the verified organization.';
  end if;

  perform public.replace_labour_wage_lines_unscoped_legacy(
    p_wage_period_id, p_lines, p_summary, p_actor_id, p_actor_name, p_actor_email
  );
end;
$$;

alter function public.bulk_update_labour_daily_rates_atomic(uuid[], numeric, date, text, uuid, text, text)
  rename to bulk_update_labour_daily_rates_atomic_unscoped_legacy;

create or replace function public.bulk_update_labour_daily_rates_atomic(
  p_organization_id uuid,
  p_worker_ids uuid[],
  p_base_rate numeric,
  p_effective_from date,
  p_reason text,
  p_actor_id uuid,
  p_actor_name text,
  p_actor_email text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_organization_id is null or exists (
    select 1
    from unnest(coalesce(p_worker_ids, '{}'::uuid[])) input(worker_id)
    left join public.labour_workers worker on worker.id = input.worker_id
    where worker.id is null or worker.organization_id <> p_organization_id
  ) then
    raise exception 'One or more labourers are outside the verified organization.';
  end if;

  if exists (
    select 1
    from public.labour_deployments deployment
    where deployment.labour_worker_id = any(coalesce(p_worker_ids, '{}'::uuid[]))
      and deployment.organization_id <> p_organization_id
  ) then
    raise exception 'A labour deployment is outside the verified organization.';
  end if;

  return public.bulk_update_labour_daily_rates_atomic_unscoped_legacy(
    p_worker_ids, p_base_rate, p_effective_from, p_reason,
    p_actor_id, p_actor_name, p_actor_email
  );
end;
$$;

alter function public.finalize_labour_attendance_dates_atomic(uuid[], date, jsonb)
  rename to finalize_labour_attendance_dates_atomic_unscoped_legacy;

create or replace function public.finalize_labour_attendance_dates_atomic(
  p_organization_id uuid,
  p_period_ids uuid[],
  p_attendance_date date,
  p_actor jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_organization_id is null or exists (
    select 1
    from unnest(coalesce(p_period_ids, '{}'::uuid[])) input(period_id)
    left join public.labour_attendance_periods period on period.id = input.period_id
    where period.id is null or period.organization_id <> p_organization_id
  ) then
    raise exception 'One or more attendance periods are outside the verified organization.';
  end if;

  return public.finalize_labour_attendance_dates_atomic_unscoped_legacy(
    p_period_ids, p_attendance_date, p_actor
  );
end;
$$;

alter function public.finalize_labour_attendance_period_atomic(uuid, jsonb)
  rename to finalize_labour_attendance_period_atomic_unscoped_legacy;

create or replace function public.finalize_labour_attendance_period_atomic(
  p_organization_id uuid,
  p_period_id uuid,
  p_actor jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_organization_id is null or not exists (
    select 1 from public.labour_attendance_periods
    where id = p_period_id and organization_id = p_organization_id
  ) then
    raise exception 'Attendance period is outside the verified organization.';
  end if;

  return public.finalize_labour_attendance_period_atomic_unscoped_legacy(
    p_period_id, p_actor
  );
end;
$$;

revoke all on function public.replace_labour_wage_lines_unscoped_legacy(uuid, jsonb, jsonb, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.bulk_update_labour_daily_rates_atomic_unscoped_legacy(uuid[], numeric, date, text, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.finalize_labour_attendance_dates_atomic_unscoped_legacy(uuid[], date, jsonb)
  from public, anon, authenticated;
revoke all on function public.finalize_labour_attendance_period_atomic_unscoped_legacy(uuid, jsonb)
  from public, anon, authenticated;

revoke all on function public.replace_labour_wage_lines(uuid, uuid, jsonb, jsonb, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.bulk_update_labour_daily_rates_atomic(uuid, uuid[], numeric, date, text, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.finalize_labour_attendance_dates_atomic(uuid, uuid[], date, jsonb)
  from public, anon, authenticated;
revoke all on function public.finalize_labour_attendance_period_atomic(uuid, uuid, jsonb)
  from public, anon, authenticated;

grant execute on function public.replace_labour_wage_lines(uuid, uuid, jsonb, jsonb, uuid, text, text)
  to service_role;
grant execute on function public.bulk_update_labour_daily_rates_atomic(uuid, uuid[], numeric, date, text, uuid, text, text)
  to service_role;
grant execute on function public.finalize_labour_attendance_dates_atomic(uuid, uuid[], date, jsonb)
  to service_role;
grant execute on function public.finalize_labour_attendance_period_atomic(uuid, uuid, jsonb)
  to service_role;

commit;
