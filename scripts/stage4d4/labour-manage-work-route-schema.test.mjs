import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const source = readFileSync(resolve(root, "supabase/migrations/202611260004_labour_manage_work_route_schema.sql"), "utf8");
const guardSecurity = readFileSync(resolve(root, "supabase/migrations/202611260005_labour_manage_work_guard_security.sql"), "utf8");
const accessSeed = readFileSync(resolve(root, "supabase/migrations/202611260006_labour_manage_work_access_seed.sql"), "utf8");

describe("Manage Work route schema forward migration", () => {
  it("contains the complete route dependency tables without catalog or permission seeds", () => {
    for (const table of [
      "labour_contractor_profiles", "labour_trades", "manpower_work_orders",
      "labour_workers", "labour_documents", "labour_deployments", "manpower_work_order_rates",
      "labour_wage_rates", "labour_attendance_periods",
      "labour_attendance_day_locks", "labour_attendance_submission_versions",
    ]) expect(source).toContain(`create table if not exists public.${table}`);
    expect(source).toContain("revoke all on table public.%I from public, anon, authenticated");
    expect(source).not.toMatch(/insert into public\.(erp_modules|erp_module_groups|role_permissions)/i);
    expect(source).not.toMatch(/drop\s+table|truncate\s+table|delete\s+from/i);
  });

  it("does not add direct browser policies or broad access", () => {
    expect(source).not.toMatch(/create policy/i);
    expect(source).not.toMatch(/using\s*\(\s*true\s*\)/i);
    expect(source).toContain("grant all on table public.%I to service_role");
  });

  it("restricts trigger-only security-definer helpers to the server role", () => {
    expect(guardSecurity).toContain("assert_labour_transfer_attendance_editable");
    expect(guardSecurity).toContain("guard_labour_transfer_attendance()");
    expect(guardSecurity).toContain("from public, anon, authenticated");
    expect(guardSecurity).toContain("to service_role");
  });

  it("keeps access metadata separate from organization entitlements", () => {
    expect(accessSeed).toContain("role_code = 'super_admin'");
    expect(accessSeed).toContain("change_deployment");
    expect(accessSeed).toContain("change_rate");
    expect(accessSeed).not.toContain("organization_modules");
    expect(accessSeed).not.toMatch(/insert into public\.(vendors|work_orders|labour_workers)/i);
  });
});
