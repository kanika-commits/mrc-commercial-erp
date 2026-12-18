begin;

do $$
begin
  if to_regclass('public.hr_employee_user_links') is null then
    raise exception 'hr_employee_user_links is required; apply 202612180002 first';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'hr_employees' and column_name = 'user_id'
  ) then
    raise exception 'Legacy hr_employees.user_id is absent; no legacy backfill is permitted';
  end if;
end $$;

create table if not exists public.hr_employee_user_link_backfill_manifest (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null unique references public.hr_employee_user_links(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  employee_id uuid not null references public.hr_employees(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  source text not null default 'legacy_hr_employees_user_id',
  created_at timestamptz not null default now()
);

alter table public.hr_employee_user_link_backfill_manifest enable row level security;
revoke all on table public.hr_employee_user_link_backfill_manifest from public, anon, authenticated;
grant all on table public.hr_employee_user_link_backfill_manifest to service_role;

with unique_legacy_users as (
  select organization_id, user_id
  from public.hr_employees
  where user_id is not null and status <> 'deleted'
  group by organization_id, user_id
  having count(*) = 1
), candidates as (
  select
    e.organization_id,
    e.id as employee_id,
    e.user_id
  from public.hr_employees e
  join public.profiles p
    on p.id = e.user_id
   and lower(coalesce(p.status, 'active')) = 'active'
  join unique_legacy_users u
    on u.organization_id = e.organization_id
   and u.user_id = e.user_id
  where e.user_id is not null
    and e.status <> 'deleted'
    and exists (
      select 1
      from public.user_access_assignments ua
      where ua.organization_id = e.organization_id
        and ua.user_id = e.user_id
    )
    and exists (
      select 1
      from public.user_roles ur
      join public.roles r on r.id = ur.role_id
      where ur.user_id = e.user_id
        and ur.organization_id = e.organization_id
        and r.organization_id = e.organization_id
        and lower(coalesce(r.status, 'active')) = 'active'
    )
  group by e.organization_id, e.id, e.user_id
), inserted as (
  insert into public.hr_employee_user_links (organization_id, employee_id, user_id)
  select c.organization_id, c.employee_id, c.user_id
  from candidates c
  where not exists (
    select 1 from public.hr_employee_user_links l
    where l.organization_id = c.organization_id
      and (l.user_id = c.user_id or l.employee_id = c.employee_id)
  )
  on conflict do nothing
  returning id, organization_id, employee_id, user_id
)
insert into public.hr_employee_user_link_backfill_manifest
  (link_id, organization_id, employee_id, user_id)
select id, organization_id, employee_id, user_id
from inserted
on conflict (link_id) do nothing;

commit;
