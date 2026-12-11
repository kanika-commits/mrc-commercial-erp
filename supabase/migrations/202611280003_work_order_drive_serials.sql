-- Clone-only forward migration for stable, organization-scoped Work Order Drive serials.
-- Apply only after the Work Order foundation exists.
begin;

do $$
begin
  if to_regclass('public.organizations') is null or to_regclass('public.work_orders') is null then
    raise exception 'Work Order Drive serials require organizations and work_orders.';
  end if;
end $$;

alter table public.work_orders
  add column if not exists drive_serial_no bigint;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'work_orders'
      and column_name = 'drive_serial_no' and data_type = 'bigint'
  ) then
    raise exception 'Existing work_orders.drive_serial_no is incompatible; expected bigint.';
  end if;
end $$;

create table if not exists public.organization_work_order_drive_sequences (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  next_serial bigint not null default 1 check (next_serial >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'organization_work_order_drive_sequences'
      and column_name = 'organization_id' and data_type = 'uuid'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'organization_work_order_drive_sequences'
      and column_name = 'next_serial' and data_type = 'bigint'
  ) then
    raise exception 'Existing organization Work Order Drive sequence table is incompatible.';
  end if;
end $$;

insert into public.organization_work_order_drive_sequences (organization_id, next_serial)
select o.id, coalesce(max(w.drive_serial_no), 0) + 1
from public.organizations o
left join public.work_orders w on w.organization_id = o.id
group by o.id
on conflict (organization_id) do nothing;

create unique index if not exists work_orders_organization_drive_serial_uidx
  on public.work_orders (organization_id, drive_serial_no)
  where drive_serial_no is not null;

create or replace function public.allocate_work_order_drive_serial(
  p_organization_id uuid,
  p_work_order_id uuid
) returns bigint
language plpgsql
security definer
set search_path = public, pg_catalog, pg_temp
as $$
declare
  v_serial bigint;
begin
  if p_organization_id is null or p_work_order_id is null then
    raise exception 'Work Order organization and ID are required.';
  end if;

  select drive_serial_no into v_serial
  from public.work_orders
  where id = p_work_order_id and organization_id = p_organization_id;
  if not found then raise exception 'Work Order does not belong to the supplied organization.'; end if;
  if v_serial is not null then return v_serial; end if;

  insert into public.organization_work_order_drive_sequences (organization_id, next_serial)
  values (p_organization_id, 1)
  on conflict (organization_id) do nothing;

  select next_serial into v_serial
  from public.organization_work_order_drive_sequences
  where organization_id = p_organization_id
  for update;

  update public.organization_work_order_drive_sequences
  set next_serial = v_serial + 1, updated_at = now()
  where organization_id = p_organization_id;

  update public.work_orders
  set drive_serial_no = v_serial
  where id = p_work_order_id and organization_id = p_organization_id and drive_serial_no is null;

  if not found then
    select drive_serial_no into v_serial from public.work_orders where id = p_work_order_id and organization_id = p_organization_id;
  end if;
  return v_serial;
end;
$$;

revoke all on table public.organization_work_order_drive_sequences from public, anon, authenticated;
grant all on table public.organization_work_order_drive_sequences to service_role;
revoke all on function public.allocate_work_order_drive_serial(uuid, uuid) from public, anon, authenticated;
grant execute on function public.allocate_work_order_drive_serial(uuid, uuid) to service_role;

commit;
