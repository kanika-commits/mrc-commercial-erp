-- Source-only foundation for Labour Master Manage Work.
--
-- This is deliberately limited to the complete vendor/Work Order records
-- required by the Labour route and its RPC dependencies. It does not replay
-- the historical ERP schema, copy historical ACLs, or create business rows.
-- Existing organizations, companies, and sites are referenced as-is.
begin;

create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  vendor_name text not null,
  vendor_type text not null,
  pan text,
  gstin text,
  aadhaar_cin text,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  pan_aadhaar_link_status text not null default 'Yet to check',
  contractor_type text,
  msme_registered boolean default false,
  msme_number text,
  msme_category text,
  updated_at timestamptz default now(),
  is_deleted boolean default false
);

create table if not exists public.work_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  site_id uuid not null references public.sites(id) on delete restrict,
  wo_number text not null,
  wo_date date,
  wo_type text,
  description text,
  status text not null default 'draft',
  created_at timestamptz not null default now(),
  wo_value numeric(18,2) default 0,
  start_date date,
  end_date date,
  retention_percent numeric(5,2) default 0,
  security_percent numeric(5,2) default 0,
  gst_percent numeric(5,2) default 18,
  approval_status text default 'draft',
  department text,
  cost_code text,
  created_by_name text,
  created_by_email text,
  created_at_user timestamptz,
  approved_by_name text,
  approved_by_email text,
  approved_at timestamptz,
  suspended_by_name text,
  suspended_by_email text,
  suspended_at timestamptz,
  is_deleted boolean default false,
  constraint work_orders_organization_id_wo_number_key unique (organization_id, wo_number)
);

create table if not exists public.work_order_vendors (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  work_order_id uuid not null references public.work_orders(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id) on delete restrict,
  vendor_role text not null,
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  constraint work_order_vendors_work_order_id_vendor_id_vendor_role_key
    unique (work_order_id, vendor_id, vendor_role)
);

create index if not exists idx_vendors_status on public.vendors (status);
create index if not exists idx_vendors_pan_aadhaar_link_status on public.vendors (pan_aadhaar_link_status);
create index if not exists idx_work_orders_approval_status on public.work_orders (approval_status);
create index if not exists idx_work_orders_company_id on public.work_orders (company_id);
create index if not exists idx_work_orders_site_id on public.work_orders (site_id);
create index if not exists idx_work_orders_status on public.work_orders (status);
create index if not exists idx_work_orders_status_approval on public.work_orders (status, approval_status);
create index if not exists idx_work_order_vendors_vendor_id on public.work_order_vendors (vendor_id);
create index if not exists idx_work_order_vendors_work_order_id on public.work_order_vendors (work_order_id);

-- Server-mediated only. No direct browser policy is added.
alter table public.vendors enable row level security;
alter table public.work_orders enable row level security;
alter table public.work_order_vendors enable row level security;
revoke all on table public.vendors, public.work_orders, public.work_order_vendors from public, anon, authenticated;
grant all on table public.vendors, public.work_orders, public.work_order_vendors to service_role;

commit;
