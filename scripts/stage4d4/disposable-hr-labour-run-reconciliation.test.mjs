import { describe, expect, it } from "vitest";
import fs from "node:fs";

const root = new URL("../..", import.meta.url);
const route = fs.readFileSync(new URL("app/api/admin/disposable-hr-labour-tests/reconcile-g-run/route.ts", root), "utf8");

describe("G disposable HR/Labour run reconciliation", () => {
  it("is Platform Owner-only and restricted to the exact clone run", () => {
    expect(route).toContain("requirePlatformOwner");
    expect(route).toContain("d680fe7c-091f-4c3a-aa3f-4a1dd6afa145");
    expect(route).toContain("run_RUNTIME_E2E_G_20261204_1045");
    expect(route).toContain("SITEQUBE_TEST_RUNTIME_G_20261201");
    expect(route).toContain("This reconciliation is restricted");
  });

  it("is idempotent and refuses conflicting parents", () => {
    expect(route).toContain("already_registered: true");
    expect(route).toContain("A conflicting Procurement parent exists; refusing to overwrite it.");
    expect(route).toContain("from(\"disposable_hr_labour_test_runs\")");
    expect(route).not.toContain("from(\"work_orders\")");
    expect(route).not.toContain("from(\"work_order_documents\")");
  });

  it("proves the active marker before inserting and cannot cross organizations", () => {
    expect(route).toContain("marker.disposable_test_run_id !== G_RUN_ID");
    expect(route).toContain("marker.disposable_test_status !== \"active\"");
    expect(route).toContain("marker.disposable_test_auth_user_id");
    expect(route).toContain("organization_id: G_ORGANIZATION_ID");
  });
});
