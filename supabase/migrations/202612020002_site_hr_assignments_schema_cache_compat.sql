begin;

-- Clone-only compatibility repair for the already source-backed Site HR
-- assignment table. This is intentionally idempotent so it is safe whether
-- the table is absent or present but missing from PostgREST's schema cache.
create table if not exists public.site_hr_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_by uuid,
  created_by_name text,
  created_by_email text,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  updated_by_email text,
  updated_at timestamptz not null default now()
);

create unique index if not exists site_hr_assignments_uidx
  on public.site_hr_assignments (organization_id, company_id, site_id, user_id);
create index if not exists site_hr_assignments_scope_idx
  on public.site_hr_assignments (organization_id, company_id, site_id, status);

alter table public.site_hr_assignments enable row level security;
grant all on public.site_hr_assignments to service_role;

-- Ensure PostgREST sees the source-backed table immediately after commit.
notify pgrst, 'reload schema';

commit;
