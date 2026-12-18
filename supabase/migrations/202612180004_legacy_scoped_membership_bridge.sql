begin;

do $$
begin
  if to_regclass('public.organization_memberships') is null then
    raise exception 'organization_memberships is required before the legacy scope bridge';
  end if;
  if to_regclass('public.user_access_assignments') is null then
    raise exception 'user_access_assignments is required before the legacy scope bridge';
  end if;
end $$;

create table if not exists public.legacy_scoped_membership_bridge_manifest (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null unique references public.organization_memberships(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  source text not null default 'user_access_assignments',
  created_at timestamptz not null default now()
);

alter table public.legacy_scoped_membership_bridge_manifest enable row level security;
revoke all on table public.legacy_scoped_membership_bridge_manifest from public, anon, authenticated;
grant all on table public.legacy_scoped_membership_bridge_manifest to service_role;

with candidates as (
  select distinct ua.organization_id, ua.user_id
  from public.user_access_assignments ua
  join public.profiles p on p.id = ua.user_id
  join auth.users au on au.id = ua.user_id
  join public.organizations o on o.id = ua.organization_id
  where lower(coalesce(p.status, 'active')) = 'active'
    and lower(coalesce(o.status, 'active')) = 'active'
), inserted as (
  insert into public.organization_memberships
    (organization_id, user_id, membership_status, membership_type, is_primary)
  select c.organization_id, c.user_id, 'active', 'legacy_scoped_assignment', false
  from candidates c
  where not exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = c.organization_id
      and m.user_id = c.user_id
  )
  on conflict (organization_id, user_id) do nothing
  returning id, organization_id, user_id
)
insert into public.legacy_scoped_membership_bridge_manifest
  (membership_id, organization_id, user_id)
select id, organization_id, user_id
from inserted
on conflict (membership_id) do nothing;

commit;
