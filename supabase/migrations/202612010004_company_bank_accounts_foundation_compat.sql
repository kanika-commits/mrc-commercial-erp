-- Tenant-safe Company Bank Accounts foundation.
-- This migration is intentionally limited to schema, ownership constraints,
-- RLS, and server-role grants. It does not seed catalog rows, permissions,
-- entitlements, assignments, or data.

begin;

do $$
begin
  if to_regclass('public.organizations') is null
     or to_regclass('public.companies') is null then
    raise exception 'organizations and companies are required before company bank accounts';
  end if;
end $$;

-- The route contract requires these columns. If a pre-existing table has a
-- different shape, fail closed rather than silently rewriting business data.
create table if not exists public.company_bank_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  company_id uuid not null,
  bank_name text not null,
  account_number text not null,
  ifsc text,
  is_default boolean not null default false,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

do $$
declare
  required_column text;
begin
  foreach required_column in array array[
    'id', 'organization_id', 'company_id', 'bank_name', 'account_number',
    'ifsc', 'is_default', 'status', 'created_at'
  ] loop
    if not exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'company_bank_accounts'
        and column_name = required_column
    ) then
      raise exception 'company_bank_accounts is missing required column %', required_column;
    end if;
  end loop;
end $$;

-- A composite parent key makes the database enforce that a bank account's
-- company belongs to the same organization as the account row.
do $$
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_class r on r.oid = c.conrelid
    join pg_namespace n on n.oid = r.relnamespace
    where n.nspname = 'public'
      and r.relname = 'companies'
      and c.contype in ('u', 'p')
      and c.conkey = array[
        (select attnum from pg_attribute where attrelid = r.oid and attname = 'id'),
        (select attnum from pg_attribute where attrelid = r.oid and attname = 'organization_id')
      ]::smallint[]
  ) then
    alter table public.companies
      add constraint companies_id_organization_key unique (id, organization_id);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.company_bank_accounts'::regclass
      and conname = 'company_bank_accounts_organization_fk'
  ) then
    alter table public.company_bank_accounts
      add constraint company_bank_accounts_organization_fk
      foreign key (organization_id) references public.organizations(id) on delete cascade;
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.company_bank_accounts'::regclass
      and conname = 'company_bank_accounts_company_organization_fk'
  ) then
    alter table public.company_bank_accounts
      add constraint company_bank_accounts_company_organization_fk
      foreign key (company_id, organization_id)
      references public.companies(id, organization_id) on delete cascade;
  end if;
end $$;

create index if not exists company_bank_accounts_organization_idx
  on public.company_bank_accounts (organization_id);
create index if not exists company_bank_accounts_company_idx
  on public.company_bank_accounts (organization_id, company_id);

alter table public.company_bank_accounts enable row level security;
revoke all on table public.company_bank_accounts from public, anon, authenticated;
grant all on table public.company_bank_accounts to service_role;

commit;
