import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const core = readFileSync(resolve(root, "supabase/migrations/202607220000_labour_manage_work_core_foundation.sql"), "utf8");
const contractor = readFileSync(resolve(root, "supabase/migrations/202607230001_create_labour_contractor_foundation.sql"), "utf8");
const operations = readFileSync(resolve(root, "supabase/migrations/202607240001_create_labour_operations_v1.sql"), "utf8");
const management = readFileSync(resolve(root, "supabase/migrations/202607250001_create_labour_management_v2.sql"), "utf8");
const atomic = readFileSync(resolve(root, "supabase/migrations/202611270001_labour_manage_work_atomic.sql"), "utf8");

describe("Labour Manage Work schema dependency contract", () => {
  it("defines complete core records and service-role-only access without browser policies", () => {
    for (const table of ["vendors", "work_orders", "work_order_vendors"]) {
      expect(core).toContain(`create table if not exists public.${table}`);
      expect(core).toContain(`alter table public.${table} enable row level security`);
    }
    expect(core).toContain("organization_id uuid not null references public.organizations(id)");
    expect(core).toContain("company_id uuid not null references public.companies(id)");
    expect(core).toContain("site_id uuid not null references public.sites(id)");
    expect(core).toContain("work_order_vendors_work_order_id_vendor_id_vendor_role_key");
    expect(core).toContain("revoke all on table public.vendors, public.work_orders, public.work_order_vendors");
    expect(core).toContain("grant all on table public.vendors, public.work_orders, public.work_order_vendors");
    expect(core).not.toMatch(/using\s*\(\s*true\s*\)/i);
  });

  it("places every atomic function dependency before the function migration", () => {
    expect("202607220000_labour_manage_work_core_foundation.sql" < "202607230001_create_labour_contractor_foundation.sql").toBe(true);
    expect("202607230001_create_labour_contractor_foundation.sql" < "202607240001_create_labour_operations_v1.sql").toBe(true);
    expect("202607240001_create_labour_operations_v1.sql" < "202607250001_create_labour_management_v2.sql").toBe(true);
    expect("202607250001_create_labour_management_v2.sql" < "202611270001_labour_manage_work_atomic.sql").toBe(true);
    expect(contractor).toContain("create table if not exists public.labour_workers");
    expect(contractor).toContain("create table if not exists public.labour_deployments");
    expect(operations).toContain("create table if not exists public.labour_trades");
    expect(operations).toContain("create table if not exists public.labour_wage_rates");
    expect(management).toContain("create table if not exists public.manpower_work_orders");
    for (const dependency of ["labour_workers", "labour_deployments", "labour_contractor_profiles", "work_orders", "manpower_work_orders", "labour_trades", "labour_wage_rates"]) {
      expect(atomic).toContain(`public.${dependency}`);
    }
  });
});
