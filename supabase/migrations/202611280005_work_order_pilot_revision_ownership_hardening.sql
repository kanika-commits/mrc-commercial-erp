-- Clone-only forward hardening for the Pilot Work Order revision tables.
-- Requires 202610080001, 202610080002, 202611260005, and the Work Order
-- ownership foundation (including work_orders(id, organization_id)).
begin;

do $$
begin
  if to_regclass('public.organizations') is null
     or to_regclass('public.work_orders') is null
     or to_regclass('public.work_order_pilot_revisions') is null
     or to_regclass('public.work_order_pilot_revision_items') is null
     or to_regclass('public.work_order_pilot_revision_artifacts') is null then
    raise exception 'Pilot revision ownership hardening requires all revision and Work Order tables.';
  end if;

  if to_regprocedure('public.approve_work_order_pilot_revision(uuid)') is not null then
    raise exception 'Apply 202611260005 before Pilot revision ownership hardening; the unscoped approval overload still exists.';
  end if;
end $$;

do $$
begin
  if exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'work_order_pilot_revisions'
      and indexname = 'work_order_pilot_revisions_id_organization_uidx'
      and indexdef not like '%(id, organization_id)%'
  ) then
    raise exception 'Existing Pilot revision organization index has the wrong column order.';
  end if;
end $$;

create unique index if not exists work_order_pilot_revisions_id_organization_uidx
  on public.work_order_pilot_revisions (id, organization_id);

do $$
begin
  if exists (
    select 1 from public.work_order_pilot_revisions r
    left join public.organizations o on o.id = r.organization_id
    left join public.work_orders w
      on w.id = r.work_order_id and w.organization_id = r.organization_id
    where o.id is null or w.id is null
  ) then
    raise exception 'Existing Pilot revisions contain an invalid organization or Work Order ownership pair.';
  end if;

  if exists (
    select 1 from public.work_order_pilot_revision_artifacts a
    left join public.work_order_pilot_revisions r
      on r.id = a.revision_id and r.organization_id = a.organization_id
    where r.id is null
  ) then
    raise exception 'Existing Pilot revision artifacts contain a mismatched revision organization.';
  end if;

  if exists (
    select 1 from public.work_order_pilot_revisions r
    left join public.work_order_pilot_revisions predecessor
      on predecessor.id = r.predecessor_revision_id
     and predecessor.organization_id = r.organization_id
    where r.predecessor_revision_id is not null and predecessor.id is null
  ) then
    raise exception 'Existing Pilot revisions contain a cross-organization predecessor reference.';
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_constraint where conname = 'work_order_pilot_revisions_organization_fk'
             and pg_get_constraintdef(oid) not like '%FOREIGN KEY (organization_id)%REFERENCES public.organizations(id)%') then
    raise exception 'Existing Pilot revision organization constraint is incompatible.';
  end if;
  if exists (select 1 from pg_constraint where conname = 'work_order_pilot_revisions_work_order_org_fk'
             and pg_get_constraintdef(oid) not like '%FOREIGN KEY (work_order_id, organization_id)%REFERENCES public.work_orders(id, organization_id)%') then
    raise exception 'Existing Pilot revision Work Order ownership constraint is incompatible.';
  end if;
  if exists (select 1 from pg_constraint where conname = 'work_order_pilot_revisions_predecessor_org_fk'
             and pg_get_constraintdef(oid) not like '%FOREIGN KEY (predecessor_revision_id, organization_id)%REFERENCES public.work_order_pilot_revisions(id, organization_id)%') then
    raise exception 'Existing Pilot predecessor ownership constraint is incompatible.';
  end if;
  if exists (select 1 from pg_constraint where conname = 'work_order_pilot_revision_artifacts_organization_fk'
             and pg_get_constraintdef(oid) not like '%FOREIGN KEY (organization_id)%REFERENCES public.organizations(id)%') then
    raise exception 'Existing Pilot artifact organization constraint is incompatible.';
  end if;
  if exists (select 1 from pg_constraint where conname = 'work_order_pilot_revision_artifacts_revision_org_fk'
             and pg_get_constraintdef(oid) not like '%FOREIGN KEY (revision_id, organization_id)%REFERENCES public.work_order_pilot_revisions(id, organization_id)%') then
    raise exception 'Existing Pilot artifact ownership constraint is incompatible.';
  end if;

  if not exists (select 1 from pg_constraint where conname = 'work_order_pilot_revisions_organization_fk') then
    alter table public.work_order_pilot_revisions
      add constraint work_order_pilot_revisions_organization_fk
      foreign key (organization_id) references public.organizations(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'work_order_pilot_revisions_work_order_org_fk') then
    alter table public.work_order_pilot_revisions
      add constraint work_order_pilot_revisions_work_order_org_fk
      foreign key (work_order_id, organization_id)
      references public.work_orders (id, organization_id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'work_order_pilot_revisions_predecessor_org_fk') then
    alter table public.work_order_pilot_revisions
      add constraint work_order_pilot_revisions_predecessor_org_fk
      foreign key (predecessor_revision_id, organization_id)
      references public.work_order_pilot_revisions (id, organization_id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'work_order_pilot_revision_artifacts_organization_fk') then
    alter table public.work_order_pilot_revision_artifacts
      add constraint work_order_pilot_revision_artifacts_organization_fk
      foreign key (organization_id) references public.organizations(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'work_order_pilot_revision_artifacts_revision_org_fk') then
    alter table public.work_order_pilot_revision_artifacts
      add constraint work_order_pilot_revision_artifacts_revision_org_fk
      foreign key (revision_id, organization_id)
      references public.work_order_pilot_revisions (id, organization_id) on delete cascade;
  end if;
end $$;

alter table public.work_order_pilot_revisions enable row level security;
alter table public.work_order_pilot_revision_items enable row level security;
alter table public.work_order_pilot_revision_artifacts enable row level security;

revoke all on table public.work_order_pilot_revisions,
  public.work_order_pilot_revision_items,
  public.work_order_pilot_revision_artifacts
  from public, anon, authenticated;
grant all on table public.work_order_pilot_revisions,
  public.work_order_pilot_revision_items,
  public.work_order_pilot_revision_artifacts
  to service_role;

revoke all on function public.approve_work_order_pilot_revision(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.approve_work_order_pilot_revision(uuid, uuid)
  to service_role;

commit;
