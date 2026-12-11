import { describe, expect, it } from "vitest";
import fs from "node:fs";

const root = new URL("../..", import.meta.url);
const migration = fs.readFileSync(new URL("supabase/migrations/202612040002_disposable_procurement_run_registry.sql", root), "utf8");
const lifecycle = fs.readFileSync(new URL("lib/disposableRunLifecycle.server.ts", root), "utf8");
const recovery = fs.readFileSync(new URL("app/api/admin/disposable-hr-labour-tests/g-run-recovery-dry-run/route.ts", root), "utf8");

describe("coordinated disposable run lifecycle", () => {
  it("prepares a service-role-only Procurement parent registry", () => {
    expect(migration).toMatch(/^begin;/i);
    expect(migration).toMatch(/commit;\s*$/i);
    expect(migration).toContain("disposable_procurement_test_runs");
    expect(migration).toContain("references public.organizations(id) on delete restrict");
    expect(migration).toContain("revoke all on public.disposable_procurement_test_runs from public, anon, authenticated");
  });

  it("registers both parents before activating the marker and refuses conflicts", () => {
    expect(lifecycle).toContain('from("disposable_hr_labour_test_runs").upsert');
    expect(lifecycle).toContain('from("disposable_procurement_test_runs").upsert');
    expect(lifecycle.indexOf('from("disposable_hr_labour_test_runs").upsert')).toBeLessThan(lifecycle.indexOf('from("organizations").update'));
    expect(lifecycle.indexOf('from("disposable_procurement_test_runs").upsert')).toBeLessThan(lifecycle.indexOf('from("organizations").update'));
    expect(lifecycle).toContain("Organization already has another disposable test run.");
  });

  it("compensates a partial parent registration and keeps recovery fail-closed", () => {
    expect(lifecycle).toContain('from("disposable_procurement_test_runs").delete()');
    expect(recovery).toContain("transitionAllowed");
    expect(recovery).toContain("protectedRecords");
    expect(recovery).toContain("conflicts");
  });
});
