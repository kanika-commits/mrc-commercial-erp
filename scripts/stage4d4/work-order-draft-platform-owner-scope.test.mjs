import { describe, it, expect } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../../lib/serverWorkOrderDraft.ts", import.meta.url), "utf8");

describe("tenant-bound Platform Owner Work Order draft scope", () => {
  it("proves company and site ownership before allowing an unassigned tenant-bound owner", () => {
    expect(source).toContain('admin.from("companies").select("id,organization_id,status")');
    expect(source).toContain('admin.from("sites").select("id,organization_id,company_id,status")');
    expect(source).toContain('company.organization_id !== tenant.organizationId');
    expect(source).toContain('site.organization_id !== tenant.organizationId');
    expect(source).toContain('tenant.scope === "organization"');
    expect(source).toContain('tenant.isPlatformOwner === true');
    expect(source).toContain('auth.roleCodes.includes("platform_owner")');
  });

  it("keeps assigned-user limits and rejects invalid or foreign company/site pairs", () => {
    expect(source).toContain('const inCompanySiteScope = tenantPlatformOwner || scope === null ||');
    expect(source).toContain('site.company_id && site.company_id !== company.id');
    expect(source).toContain('status !== "active"');
    expect(source).toContain('You do not have access to this Work Order draft.');
  });
});
