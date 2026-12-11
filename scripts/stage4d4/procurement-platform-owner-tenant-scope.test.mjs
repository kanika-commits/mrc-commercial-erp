import { describe, expect, it } from "vitest";
import { applyOrganizationAccess, hasGlobalProcurementAccess } from "../../lib/serverProcurementAccess.ts";

describe("Procurement Platform Owner tenant binding", () => {
  it("keeps the global control-plane role tenant-scoped after hostname binding", () => {
    const context = {
      roleCodes: ["platform_owner"],
      isGlobalAccess: true,
      organizations: ["org-a"],
      tenantContext: { organizationId: "org-a" },
    };

    expect(hasGlobalProcurementAccess(context)).toBe(false);
    const filters = [];
    const query = {
      in(column, values) {
        filters.push([column, values]);
        return this;
      },
    };
    expect(applyOrganizationAccess(query, context)).toBe(query);
    expect(filters).toEqual([["organization_id", ["org-a"]]]);
  });

  it("keeps the unbound control-plane helper global for explicit Platform Owner APIs", () => {
    expect(hasGlobalProcurementAccess({ roleCodes: ["platform_owner"], isGlobalAccess: true })).toBe(true);
  });
});
