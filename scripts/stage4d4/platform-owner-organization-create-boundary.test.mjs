import { describe, expect, it } from "vitest";
import fs from "node:fs";

const root = new URL("../../", import.meta.url);

describe("Platform Owner organization creation boundary", () => {
  it("uses control-plane authorization instead of the selected tenant entitlement", () => {
    const source = fs.readFileSync(new URL("app/api/admin/create-organization/route.ts", root), "utf8");
    expect(source).toContain('import { requirePlatformOwner } from "@/lib/serverPlatform"');
    expect(source).toContain("const permission = await requirePlatformOwner(request);");
    expect(source).not.toContain('requirePermission(request, "organizations", "add")');
    expect(source).toContain('"provision_organization_control_plane"');
  });

  it("keeps disposable Item Master assignment clone-gated and organization-scoped", () => {
    const source = fs.readFileSync(new URL("app/api/admin/organizations/[id]/modules/route.ts", root), "utf8");
    expect(source).toContain('process.env.SITEQUBE_DISPOSABLE_TESTS_ENABLED === "true"');
    const moduleRoute = fs.readFileSync("app/api/admin/organizations/[id]/modules/route.ts", "utf8");
    expect(moduleRoute).toMatch(/const DISPOSABLE_TEST_MODULES = new Set\(\["procurement_items", "invoices", "vendors"/);
    expect(moduleRoute).toContain('"ra_bills", "ra_approval", "payments", "debit_notes", "credit_notes"');
    expect(source).toContain("row?.is_disposable_test === true");
    expect(source).toContain('row?.disposable_test_status === "active"');
    expect(source).toContain('payload.runtime_test === true');
    expect(source).toContain('eq("organization_id", organizationId)');
    expect(source).toContain("ensureOrganizationSuperAdminModulePermissions");
  });
});
