import { describe, expect, it } from "vitest";
import { hasServerPermission } from "../../lib/serverPermissions.ts";

describe("tenant Super Admin permission boundary", () => {
  it("allows any action only inside a selected organization context", () => {
    const context = {
      roleCodes: ["super_admin"],
      permissions: [],
      tenantContext: { scope: "organization", organizationId: "org-a" },
    };
    expect(hasServerPermission(context, "labour_muster_configuration", "edit_attendance_policy")).toBe(true);
    expect(hasServerPermission(context, "procurement_items", "edit")).toBe(true);
  });

  it("does not turn a global role into tenant permission", () => {
    const context = { roleCodes: ["super_admin"], permissions: [], tenantContext: null };
    expect(hasServerPermission(context, "procurement_items", "edit")).toBe(false);
  });

  it("does not replace explicit permission checks for ordinary tenant roles", () => {
    const context = {
      roleCodes: ["tenant_user"],
      permissions: [{ module_code: "procurement_items", action_code: "view", allowed: true }],
      tenantContext: { scope: "organization", organizationId: "org-a" },
    };
    expect(hasServerPermission(context, "procurement_items", "view")).toBe(true);
    expect(hasServerPermission(context, "procurement_items", "edit")).toBe(false);
  });
});
