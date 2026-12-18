begin;

create table if not exists public.hr_employee_user_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  employee_id uuid not null references public.hr_employees(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, employee_id),
  unique (organization_id, user_id)
);

alter table public.hr_employee_user_links enable row level security;
revoke all on table public.hr_employee_user_links from public, anon, authenticated;
grant all on table public.hr_employee_user_links to service_role;
create index if not exists hr_employee_user_links_org_user_idx on public.hr_employee_user_links(organization_id, user_id);
create index if not exists hr_employee_user_links_org_employee_idx on public.hr_employee_user_links(organization_id, employee_id);

commit;
