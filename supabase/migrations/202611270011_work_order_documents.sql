-- Incremental Work Order document foundation for the tenant clone.
-- Requires the Work Order foundation and organizations to exist.
-- Server-mediated only: browser roles receive no table privileges or policies.

begin;

do $$
begin
  if to_regclass('public.organizations') is null
     or to_regclass('public.work_orders') is null then
    raise exception 'Work Order document foundation requires organizations and work_orders.';
  end if;
end $$;

-- The parent primary key is globally unique, but this composite key lets the
-- child enforce that organization_id and work_order_id always agree.
create unique index if not exists work_orders_organization_id_id_uidx
  on public.work_orders (id, organization_id);

do $$
begin
  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'work_orders'
      and indexname = 'work_orders_organization_id_id_uidx'
      and indexdef like '%(id, organization_id)%'
  ) then
    raise exception 'Existing work_orders_organization_id_id_uidx has the wrong column order.';
  end if;
end $$;

create table if not exists public.work_order_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  work_order_id uuid not null,
  file_name text not null,
  file_url text not null,
  file_path text not null,
  uploaded_at timestamptz default now(),
  drive_sync_key text,
  drive_sync_status text,
  drive_sync_error text,
  constraint work_order_documents_work_order_org_fk
    foreign key (work_order_id, organization_id)
    references public.work_orders (id, organization_id)
    on delete cascade,
  constraint work_order_documents_drive_sync_status_ck
    check (drive_sync_status is null or drive_sync_status in ('pending', 'running', 'succeeded', 'failed'))
);

do $$
declare
  v_column text;
begin
  foreach v_column in array array['id', 'organization_id', 'work_order_id', 'file_name', 'file_url', 'file_path', 'uploaded_at', 'drive_sync_key', 'drive_sync_status', 'drive_sync_error'] loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'work_order_documents'
        and column_name = v_column
    ) then
      raise exception 'Existing public.work_order_documents is incompatible: missing column %.', v_column;
    end if;
  end loop;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.work_order_documents'::regclass
      and conname = 'work_order_documents_work_order_org_fk'
      and pg_get_constraintdef(oid) like '%FOREIGN KEY (work_order_id, organization_id)%REFERENCES%work_orders(id, organization_id)%'
  ) then
    raise exception 'Existing public.work_order_documents is incompatible: organization/work-order ownership constraint is missing.';
  end if;
end $$;

create index if not exists work_order_documents_organization_idx
  on public.work_order_documents (organization_id, work_order_id, uploaded_at);

create index if not exists work_order_documents_work_order_idx
  on public.work_order_documents (work_order_id, uploaded_at);

create unique index if not exists work_order_documents_drive_sync_key_uidx
  on public.work_order_documents (work_order_id, drive_sync_key)
  where drive_sync_key is not null;

alter table public.work_order_documents enable row level security;
revoke all on table public.work_order_documents from public, anon, authenticated;
grant all on table public.work_order_documents to service_role;

commit;
