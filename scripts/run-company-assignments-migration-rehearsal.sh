#!/usr/bin/env bash
set -euo pipefail

# Disposable-only rehearsal. It never reads project credentials or connects to Supabase.
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
NAME="siteqube-company-assignments-rehearsal-$$"
PORT="${COMPANY_ASSIGNMENTS_REHEARSAL_PORT:-55439}"
DOCKER_CONTEXT="${DOCKER_CONTEXT:-desktop-linux}"
DOCKER=(docker --context "$DOCKER_CONTEXT")
cleanup(){ "${DOCKER[@]}" rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM
"${DOCKER[@]}" run -d --name "$NAME" -e POSTGRES_PASSWORD=rehearsal -p "127.0.0.1:${PORT}:5432" postgres:16 >/dev/null
for _ in $(seq 1 60); do
  pg_isready -h 127.0.0.1 -p "$PORT" -U postgres >/dev/null 2>&1 && break
  sleep 1
done
pg_isready -h 127.0.0.1 -p "$PORT" -U postgres >/dev/null
PSQL=(psql "host=127.0.0.1 port=${PORT} user=postgres password=rehearsal dbname=postgres" -v ON_ERROR_STOP=1)

"${PSQL[@]}" <<'SQL'
create extension if not exists pgcrypto;
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid()
returns uuid
language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema public, auth to anon, authenticated, service_role;
create table public.organizations(id uuid primary key);
create table public.companies(id uuid primary key, organization_id uuid not null, status text not null default 'active', company_name text);
create table public.hr_designations(id uuid primary key, organization_id uuid not null, status text not null default 'active', designation_name text);
create table public.hr_employees(id uuid primary key, organization_id uuid not null, company_id uuid, designation_id uuid, user_id uuid, status text not null default 'active', date_of_joining date);
create unique index companies_id_org_uq on public.companies(id, organization_id);
create unique index designations_id_org_uq on public.hr_designations(id, organization_id);
create unique index employees_id_org_uq on public.hr_employees(id, organization_id);
create table public.procurement_purchase_orders(
  id uuid primary key, organization_id uuid not null, company_id uuid, status text not null,
  supporting_documents_manifest jsonb, submitted_by uuid, submitted_by_name text, submitted_at timestamptz,
  approved_by uuid, approved_by_name text, approved_at timestamptz,
  issued_by uuid, issued_by_name text, issued_at timestamptz, updated_at timestamptz
);
create table public.procurement_purchase_order_documents(
  id uuid primary key default gen_random_uuid(), organization_id uuid not null, purchase_order_id uuid,
  document_type text, original_file_name text, storage_provider text, storage_bucket text, storage_key text,
  mime_type text, size_bytes bigint, sort_order integer, status text default 'active', created_at timestamptz default now()
);
create table public.procurement_purchase_order_events(
  id uuid primary key default gen_random_uuid(), purchase_order_id uuid, event_type text,
  event_note text, actor_id uuid, actor_name text, actor_email text
);
create table public.employee_signature_profiles(id uuid primary key, employee_id uuid, organization_id uuid, is_active boolean default true, updated_at timestamptz, created_at timestamptz default now());
insert into public.organizations values ('00000000-0000-0000-0000-000000000001');
insert into public.companies values ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','active','Synthetic Co');
insert into public.hr_designations values ('00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000001','active','Synthetic Approver');
insert into public.hr_employees values ('00000000-0000-0000-0000-000000000031','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000041','active',current_date);
insert into public.procurement_purchase_orders(id,organization_id,company_id,status,supporting_documents_manifest) values ('00000000-0000-0000-0000-000000000051','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011','draft','[{"existing":true}]');
SQL

"${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/202612010020_hr_employee_company_assignments_foundation.sql"
"${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/202609100016_hr_employee_company_assignments_po_approver_snapshot.sql"

"${PSQL[@]}" <<'SQL'
create temp table rehearsal_before as select count(*)::int as assignments from public.hr_employee_company_assignments;
create temp table rehearsal_po_before as select id, supporting_documents_manifest from public.procurement_purchase_orders;
do $$ begin
  if (select count(*) from public.hr_employee_company_assignments) <> 1 then raise exception 'assignment backfill count mismatch'; end if;
  if (select supporting_documents_manifest from public.procurement_purchase_orders where id='00000000-0000-0000-0000-000000000051') <> '[{"existing":true}]'::jsonb then raise exception 'PO snapshot changed during apply'; end if;
end $$;
SQL

# Safe rollback: restore the exact pre-016 function; retain the assignment table,
# its foundation constraints, and all additive PO snapshot columns/data.
node - "$ROOT_DIR/supabase/migrations/202609060005_procurement_purchase_orders_non_rfq_workflow_documents.sql" <<'NODE' | "${PSQL[@]}"
const fs=require('fs');
const s=fs.readFileSync(process.argv[2],'utf8');
const m=s.match(/create or replace function public\.transition_procurement_purchase_order_atomic[\s\S]*?\$function\$;/);
if(!m) throw new Error('prior function not found');
process.stdout.write(m[0]+'\n');
NODE

"${PSQL[@]}" <<'SQL'
do $$ begin
  if (select count(*) from public.hr_employee_company_assignments) <> 1 then raise exception 'assignment rows not preserved by rollback'; end if;
  if (select supporting_documents_manifest from public.procurement_purchase_orders where id='00000000-0000-0000-0000-000000000051') <> '[{"existing":true}]'::jsonb then raise exception 'PO snapshot not preserved by rollback'; end if;
  if not has_table_privilege('service_role','public.hr_employee_company_assignments','SELECT') then raise exception 'assignment grant missing'; end if;
end $$;
SQL

# Reapply is intentionally run after the safe rollback. It must remain idempotent.
"${PSQL[@]}" -f "$ROOT_DIR/supabase/migrations/202609100016_hr_employee_company_assignments_po_approver_snapshot.sql"
"${PSQL[@]}" <<'SQL'
do $$ begin
  if (select count(*) from public.hr_employee_company_assignments) <> 1 then raise exception 'assignment reapply duplicated data'; end if;
  if (select supporting_documents_manifest from public.procurement_purchase_orders where id='00000000-0000-0000-0000-000000000051') <> '[{"existing":true}]'::jsonb then raise exception 'PO snapshot changed during reapply'; end if;
  if has_table_privilege('anon','public.hr_employee_company_assignments','SELECT') then raise exception 'anon assignment SELECT boundary missing'; end if;
  if has_table_privilege('authenticated','public.hr_employee_company_assignments','SELECT') then raise exception 'authenticated assignment SELECT boundary missing'; end if;
  if not has_table_privilege('service_role','public.hr_employee_company_assignments','SELECT') then raise exception 'service_role assignment SELECT missing'; end if;
end $$;
SQL
echo 'PASS: 202612010020 foundation, 202609100016 apply, data-preserving function rollback, and reapply'
