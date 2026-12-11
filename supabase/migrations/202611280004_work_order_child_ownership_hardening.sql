-- Clone-only forward migration for Work Order child ownership and server-only access.
-- Requires 202611270011_work_order_documents.sql and the Work Order child tables.
begin;

do $$
begin
  if to_regclass('public.organizations') is null
     or to_regclass('public.work_orders') is null
     or to_regclass('public.work_order_changes') is null
     or to_regclass('public.work_order_drive_folders') is null
     or to_regclass('public.work_order_item_masters') is null
     or to_regclass('public.work_order_items') is null then
    raise exception 'Work Order child ownership hardening requires all Work Order parent and child tables.';
  end if;
end $$;

create unique index if not exists work_orders_organization_id_id_uidx
  on public.work_orders (id, organization_id);

create unique index if not exists work_order_item_masters_organization_id_id_uidx
  on public.work_order_item_masters (id, organization_id);

do $$
begin
  if exists (
    select 1
    from public.work_order_changes c
    left join public.work_orders w
      on w.id = c.work_order_id and w.organization_id = c.organization_id
    where w.id is null
  ) then
    raise exception 'Existing work_order_changes rows contain a mismatched or orphaned organization/work_order pair.';
  end if;

  if exists (
    select 1
    from public.work_order_drive_folders f
    left join public.work_orders w
      on w.id = f.work_order_id and w.organization_id = f.organization_id
    where w.id is null
  ) then
    raise exception 'Existing work_order_drive_folders rows contain a mismatched or orphaned organization/work_order pair.';
  end if;

  if exists (
    select 1
    from public.work_order_items i
    left join public.work_orders w
      on w.id = i.work_order_id and w.organization_id = i.organization_id
    where w.id is null
  ) then
    raise exception 'Existing work_order_items rows contain a mismatched or orphaned organization/work_order pair.';
  end if;

  if exists (
    select 1
    from public.work_order_items i
    left join public.work_order_item_masters m
      on m.id = i.item_master_id and m.organization_id = i.organization_id
    where m.id is null
  ) then
    raise exception 'Existing work_order_items rows contain a mismatched or orphaned organization/item-master pair.';
  end if;
end $$;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'work_order_changes_work_order_org_fk') then
    alter table public.work_order_changes
      add constraint work_order_changes_work_order_org_fk
      foreign key (work_order_id, organization_id)
      references public.work_orders (id, organization_id)
      on delete cascade;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'work_order_drive_folders_work_order_org_fk') then
    alter table public.work_order_drive_folders
      add constraint work_order_drive_folders_work_order_org_fk
      foreign key (work_order_id, organization_id)
      references public.work_orders (id, organization_id)
      on delete cascade;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'work_order_items_work_order_org_fk') then
    alter table public.work_order_items
      add constraint work_order_items_work_order_org_fk
      foreign key (work_order_id, organization_id)
      references public.work_orders (id, organization_id)
      on delete cascade;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'work_order_items_item_master_org_fk') then
    alter table public.work_order_items
      add constraint work_order_items_item_master_org_fk
      foreign key (item_master_id, organization_id)
      references public.work_order_item_masters (id, organization_id)
      on delete restrict;
  end if;
end $$;

alter table public.work_order_changes enable row level security;
alter table public.work_order_drive_folders enable row level security;
alter table public.work_order_item_masters enable row level security;
alter table public.work_order_items enable row level security;

revoke all on table public.work_order_changes, public.work_order_drive_folders,
  public.work_order_item_masters, public.work_order_items
  from public, anon, authenticated;

grant all on table public.work_order_changes, public.work_order_drive_folders,
  public.work_order_item_masters, public.work_order_items
  to service_role;

commit;
