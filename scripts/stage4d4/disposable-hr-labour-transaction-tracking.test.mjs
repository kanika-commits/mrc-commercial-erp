import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { HR_LABOUR_TEST_TABLES, HR_LABOUR_CLEANUP_ORDER, validateHrLabourManifest, buildHrLabourCleanupPlan } from "../../lib/disposableHrLabourCleanup.server.ts";

const root = new URL("../..", import.meta.url);
const migration = fs.readFileSync(new URL("supabase/migrations/202612030002_disposable_hr_labour_transaction_tracking.sql", root), "utf8");

describe("disposable HR/Labour transaction provenance", () => {
  it("tracks the non-Drive transaction graph server-side", () => {
    for (const table of [
      "labour_attendance_periods", "labour_attendance", "labour_wage_periods", "labour_wage_lines",
      "labour_advances", "labour_advance_recoveries", "labour_attendance_submission_versions",
      "labour_attendance_submission_version_rows", "labour_overtime_requests",
    ]) expect(HR_LABOUR_TEST_TABLES).toContain(table);
    expect(migration).toContain("track_disposable_hr_labour_transaction");
    expect(migration).toContain("disposable_test_status");
    expect(migration).toContain("required_column");
    expect(migration).toContain("on conflict (run_id,organization_id,table_name,record_id) do nothing");
    expect(migration).not.toMatch(/p_run_id/);
  });

  it("keeps the full transaction graph in the exact cleanup order", () => {
    for (const table of ["labour_attendance", "labour_wage_periods", "labour_wage_lines", "labour_advances", "labour_advance_recoveries"]) {
      expect(HR_LABOUR_CLEANUP_ORDER).toContain(table);
    }
    const snapshot = {
      runId: "run_RUNTIME_SYNTHETIC", organizationIds: ["org-g"], authUserIds: [], auditRetained: true,
      userRecords: [], storage: [],
      records: [
        ["labour_attendance_periods", "period"], ["labour_attendance", "attendance"],
        ["labour_wage_periods", "wage"], ["labour_wage_lines", "line"],
        ["labour_advances", "advance"], ["labour_advance_recoveries", "recovery"],
      ].map(([table, id]) => ({ runId: "run_RUNTIME_SYNTHETIC", organizationId: "org-g", table, id, ownership: { strategy: "direct", column: "organization_id" } })),
    };
    expect(() => validateHrLabourManifest(snapshot)).not.toThrow();
    expect(buildHrLabourCleanupPlan(snapshot).operations.filter((x) => x.kind === "record_delete")).toHaveLength(6);
  });

  it("fails closed for a mismatched run and excludes untracked rows from a dry-run manifest", () => {
    const base = { runId: "run_RUNTIME_SYNTHETIC", organizationIds: ["org-g"], authUserIds: [], auditRetained: true, userRecords: [], storage: [] };
    expect(() => validateHrLabourManifest({ ...base, records: [{ runId: "run_OTHER", organizationId: "org-g", table: "labour_attendance", id: "x", ownership: { strategy: "direct", column: "organization_id" } }] })).toThrow(/run/);
    const plan = buildHrLabourCleanupPlan({ ...base, records: [{ runId: base.runId, organizationId: "org-g", table: "labour_attendance", id: "tracked", ownership: { strategy: "direct", column: "organization_id" } }] });
    expect(plan.operations.some((x) => x.kind === "record_delete" && x.id === "untracked")).toBe(false);
  });
});
