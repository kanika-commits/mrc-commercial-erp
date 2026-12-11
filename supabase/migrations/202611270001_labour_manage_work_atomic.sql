-- Keep Labour Master assignment and Daily Wage changes atomic.  The route
-- performs the Platform Owner check; this SECURITY DEFINER function still
-- binds every mutation to the supplied organization and parent records.
create or replace function public.save_labour_manage_work_atomic(
  p_worker_id uuid,
  p_organization_id uuid,
  p_contractor_profile_id uuid,
  p_company_id uuid,
  p_site_id uuid,
  p_work_order_id uuid,
  p_manpower_work_order_id uuid,
  p_commercial_model text,
  p_trade text,
  p_labour_trade_id uuid,
  p_skill_level text,
  p_wage_type text,
  p_wage_rate numeric,
  p_effective_from date,
  p_effective_to date,
  p_deployment_reason text,
  p_rate_base numeric,
  p_rate_effective_from date,
  p_rate_reason text,
  p_actor_id uuid,
  p_actor_name text,
  p_actor_email text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_worker public.labour_workers%rowtype;
  v_open public.labour_deployments%rowtype;
  v_deployment_id uuid;
  v_rate public.labour_wage_rates%rowtype;
begin
  if p_worker_id is null or p_organization_id is null or p_effective_from is null then
    raise exception 'Worker, organization and effective date are required.';
  end if;
  select * into v_worker
    from public.labour_workers
   where id = p_worker_id and organization_id = p_organization_id and status <> 'deleted'
   for update;
  if not found then raise exception 'Labourer not found.'; end if;
  if v_worker.status <> 'active' then
    raise exception 'Combined Manage Work requires an active labourer; use the Platform Owner reactivation path.';
  end if;

  if not exists (select 1 from public.companies where id = p_company_id and organization_id = p_organization_id) then
    raise exception 'Selected company is not available.';
  end if;
  if not exists (select 1 from public.sites where id = p_site_id and organization_id = p_organization_id) then
    raise exception 'Selected site is not available.';
  end if;
  if not exists (select 1 from public.labour_contractor_profiles where id = p_contractor_profile_id and organization_id = p_organization_id and contractor_status = 'active') then
    raise exception 'Selected labour contractor is not available.';
  end if;
  if p_work_order_id is not null and not exists (
    select 1 from public.work_orders
     where id = p_work_order_id and organization_id = p_organization_id
       and company_id = p_company_id and site_id = p_site_id
       and status = 'active' and approval_status = 'approved' and is_deleted = false
  ) then
    raise exception 'Selected Work Order is not approved for this organization, company and site.';
  end if;
  if p_manpower_work_order_id is not null and not exists (
    select 1 from public.manpower_work_orders
     where id = p_manpower_work_order_id and organization_id = p_organization_id
       and company_id = p_company_id and site_id = p_site_id
       and contractor_profile_id = p_contractor_profile_id and status = 'approved'
  ) then
    raise exception 'Selected Manpower Work Order is not available for this organization, contractor, company and site.';
  end if;
  if not exists (select 1 from public.labour_trades where id = p_labour_trade_id and organization_id = p_organization_id and status = 'active') then
    raise exception 'Selected Labour Category is not available.';
  end if;
  if p_commercial_model not in ('contract_basis', 'daily_wage') then raise exception 'Invalid commercial model.'; end if;
  if p_commercial_model = 'daily_wage' and (p_wage_rate is null or p_wage_rate <= 0) then raise exception 'A positive Daily Rate is required.'; end if;

  select * into v_open
    from public.labour_deployments
   where labour_worker_id = p_worker_id and organization_id = p_organization_id
     and status = 'active' and effective_to is null
   for update;
  if v_open.id is not null and p_effective_from <= v_open.effective_from then
    raise exception 'New deployment must start after the current deployment start date.';
  end if;
  if exists (
    select 1 from public.labour_deployments d
     where d.labour_worker_id = p_worker_id and d.organization_id = p_organization_id
       and d.id is distinct from v_open.id
       and d.effective_from <= coalesce(p_effective_to, '9999-12-31'::date)
       and coalesce(d.effective_to, '9999-12-31'::date) >= p_effective_from
  ) then raise exception 'Deployment dates overlap an existing deployment.'; end if;

  if v_open.id is not null then
    update public.labour_deployments
       set effective_to = p_effective_from - 1, status = 'ended', updated_at = now(),
           updated_by = p_actor_id, updated_by_name = p_actor_name, updated_by_email = p_actor_email
     where id = v_open.id and organization_id = p_organization_id and labour_worker_id = p_worker_id;
  end if;

  insert into public.labour_deployments (
    organization_id, labour_worker_id, contractor_profile_id, company_id, site_id,
    work_order_id, manpower_work_order_id, commercial_model, trade, labour_trade_id,
    skill_level, wage_type, wage_rate, effective_from, effective_to, status,
    deployment_reason, created_by, created_by_name, created_by_email, updated_by,
    updated_by_name, updated_by_email, updated_at
  ) values (
    p_organization_id, p_worker_id, p_contractor_profile_id, p_company_id, p_site_id,
    p_work_order_id, p_manpower_work_order_id, p_commercial_model, p_trade, p_labour_trade_id,
    p_skill_level, p_wage_type, p_wage_rate, p_effective_from, p_effective_to,
    case when p_effective_to is null then 'active' else 'ended' end, p_deployment_reason,
    p_actor_id, p_actor_name, p_actor_email, p_actor_id, p_actor_name, p_actor_email, now()
  ) returning id into v_deployment_id;

  update public.labour_workers
     set status = 'active', current_contractor_profile_id = p_contractor_profile_id,
         current_company_id = p_company_id, current_site_id = p_site_id,
         current_work_order_id = p_work_order_id, labour_trade_id = p_labour_trade_id,
         trade = coalesce(p_trade, trade), skill_level = coalesce(p_skill_level, skill_level),
         updated_at = now(), updated_by = p_actor_id, updated_by_name = p_actor_name,
         updated_by_email = p_actor_email
   where id = p_worker_id and organization_id = p_organization_id;

  if p_rate_base is not null then
    if p_commercial_model <> 'daily_wage' or p_rate_effective_from is distinct from p_effective_from then
      raise exception 'Combined rate changes require a Daily Wage rate effective on the deployment date.';
    end if;
    if p_rate_base <= 0 or nullif(btrim(coalesce(p_rate_reason, '')), '') is null then
      raise exception 'A positive rate and reason are required.';
    end if;
    select * into v_rate from public.labour_wage_rates r
     where r.labour_worker_id = p_worker_id and r.organization_id = p_organization_id
       and r.status <> 'cancelled'
       and r.effective_from <= p_rate_effective_from
       and coalesce(r.effective_to, '9999-12-31'::date) >= p_rate_effective_from
     order by r.effective_from desc limit 1 for update;
    if v_rate.id is not null and v_rate.effective_from < p_rate_effective_from then
      update public.labour_wage_rates set effective_to = p_rate_effective_from - 1, updated_at = now(),
        updated_by = p_actor_id, updated_by_name = p_actor_name, updated_by_email = p_actor_email
       where id = v_rate.id and organization_id = p_organization_id;
    elsif v_rate.id is not null then
      raise exception 'Wage rate dates overlap an existing wage rate.';
    end if;
    if exists (select 1 from public.labour_wage_rates r where r.labour_worker_id = p_worker_id and r.organization_id = p_organization_id and r.status <> 'cancelled' and r.effective_from <= coalesce(p_rate_effective_from, '9999-12-31'::date) and coalesce(r.effective_to, '9999-12-31'::date) >= p_rate_effective_from) then
      raise exception 'Wage rate dates overlap an existing wage rate.';
    end if;
    insert into public.labour_wage_rates (
      organization_id, labour_worker_id, deployment_id, contractor_profile_id, company_id, site_id,
      work_order_id, trade_id, skill_level, wage_type, base_rate, effective_from, effective_to,
      status, reason, created_by, created_by_name, created_by_email
    ) values (
      p_organization_id, p_worker_id, v_deployment_id, p_contractor_profile_id, p_company_id, p_site_id,
      p_work_order_id, p_labour_trade_id, p_skill_level, p_wage_type, p_rate_base, p_rate_effective_from,
      p_effective_to, 'active', p_rate_reason, p_actor_id, p_actor_name, p_actor_email
    );
  end if;
  return v_deployment_id;
end;
$$;

revoke all on function public.save_labour_manage_work_atomic(uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, uuid, text, text, numeric, date, date, text, numeric, date, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.save_labour_manage_work_atomic(uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, uuid, text, text, numeric, date, date, text, numeric, date, text, uuid, text, text) to service_role;
