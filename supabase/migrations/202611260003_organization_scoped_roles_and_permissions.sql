-- Candidate only: organization-owned tenant role administration.
-- Existing NULL organization_id rows remain global system/platform roles.

begin;

alter table public.roles
  add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

alter table public.user_roles
  add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

alter table public.role_permissions
  add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

alter table public.roles
  drop constraint if exists roles_role_code_key;

create unique index if not exists roles_organization_role_code_unique
  on public.roles (organization_id, role_code)
  where organization_id is not null;

create index if not exists roles_organization_status_idx
  on public.roles (organization_id, status, role_name);

create index if not exists user_roles_user_organization_idx
  on public.user_roles (user_id, organization_id, role_id);

create index if not exists role_permissions_organization_role_idx
  on public.role_permissions (organization_id, role_id, module_code, action_code);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.roles'::regclass
      and conname = 'roles_id_organization_unique'
  ) then
    alter table public.roles
      add constraint roles_id_organization_unique unique (id, organization_id);
  end if;
end
$$;

-- A non-NULL tenant assignment can reference only a role owned by that same
-- tenant. Existing global rows keep NULL organization_id and remain compatible.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.user_roles'::regclass
      and conname = 'user_roles_role_organization_fk'
  ) then
    alter table public.user_roles
      add constraint user_roles_role_organization_fk
      foreign key (role_id, organization_id)
      references public.roles (id, organization_id);
  end if;
end
$$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.role_permissions'::regclass
      and conname = 'role_permissions_role_organization_fk'
  ) then
    alter table public.role_permissions
      add constraint role_permissions_role_organization_fk
      foreign key (role_id, organization_id)
      references public.roles (id, organization_id);
  end if;
end
$$;

revoke all on public.roles from public, anon, authenticated;
revoke all on public.user_roles from public, anon, authenticated;
revoke all on public.role_permissions from public, anon, authenticated;

grant all on public.roles to service_role;
grant all on public.user_roles to service_role;
grant all on public.role_permissions to service_role;

commit;
