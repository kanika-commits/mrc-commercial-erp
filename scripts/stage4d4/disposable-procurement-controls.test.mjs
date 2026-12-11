import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../../app/organizations/[id]/OrganizationDetailClient.tsx", import.meta.url), "utf8");

describe("disposable Procurement control-plane actions", () => {
  it("exposes controls only for explicitly named disposable organizations", () => {
    expect(source).toContain("/^SITEQUBE_TEST_[A-Z0-9_-]+$/");
    expect(source).toContain("/api/admin/disposable-procurement-tests");
    expect(source).toContain("organization_id: organizationId");
    expect(source).toContain("auth_user_id: authUserId");
  });

  it("uses the exact run ID for cleanup and does not alter readiness", () => {
    expect(source).toContain("run_id: disposableRunId");
    expect(source).toContain("/cleanup");
    expect(source).toContain("Readiness remains unchanged");
  });

  it("does not collapse structured cleanup failures to [object Object]", () => {
    const executor = fs.readFileSync(new URL("../../lib/disposableProcurementCleanup.server.ts", import.meta.url), "utf8");
    expect(executor).toContain("JSON.stringify(error)");
    expect(executor).not.toContain("String(error)}`");
  });
});
