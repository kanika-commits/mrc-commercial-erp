import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { applyCompanySiteAccess } from "../../lib/serverProcurementAccess.ts";

function query() {
  const filters = [];
  const q = {
    eq(column, value) { filters.push(["eq", column, value]); return q; },
    in(column, values) { filters.push(["in", column, values]); return q; },
  };
  return { q, filters };
}

describe("procurement queue tenant scope", () => {
  it("does not advertise line approval to an unassigned Platform Owner", () => {
    const source = fs.readFileSync("app/api/procurement/requisitions/route.ts", "utf8");
    expect(source).toContain("currentStep?.approver_user_id === auth.user.id), line_attachments");
    expect(source).not.toContain("currentStep?.approver_user_id === auth.user.id || isApprovalAdmin");
  });

  it("lets a tenant-bound Platform Owner see PR 0004 with no assignments", () => {
    const { q, filters } = query();
    const result = applyCompanySiteAccess(q, {
      tenantContext: { organizationId: "g-org" },
      companies: [],
      sites: [],
      isGlobalAccess: true,
      roleCodes: ["platform_owner"],
    });
    expect(result).toBe(q);
    expect(filters).toEqual([["eq", "organization_id", "g-org"]]);
  });

  it("keeps assigned users restricted to their company/site", () => {
    const { q, filters } = query();
    applyCompanySiteAccess(q, {
      tenantContext: { organizationId: "g-org" },
      companies: ["g-company"],
      sites: ["g-site"],
      roleCodes: [],
    });
    expect(filters).toEqual([
      ["eq", "organization_id", "g-org"],
      ["in", "site_id", ["g-site"]],
    ]);
  });

  it("keeps foreign-tenant requisitions outside the queue", () => {
    const { q, filters } = query();
    applyCompanySiteAccess(q, {
      tenantContext: { organizationId: "g-org" },
      companies: [],
      sites: [],
      roleCodes: ["platform_owner"],
    });
    expect(filters.some(([kind, column, value]) => kind === "eq" && column === "organization_id" && value === "g-org")).toBe(true);
    expect(filters.some(([kind, column, value]) => kind === "eq" && column === "organization_id" && value !== "g-org")).toBe(false);
  });
});
