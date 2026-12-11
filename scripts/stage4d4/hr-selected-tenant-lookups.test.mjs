import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("selected-tenant HR lookup contract", () => {
  it("passes only the trusted selected organization to global-scope company/site endpoints", () => {
    const source = fs.readFileSync(new URL("../../components/hr/useHrLookups.ts", import.meta.url), "utf8");
    expect(source).toContain('access.tenantContext?.scope === "organization"');
    expect(source).toContain("access.tenantContext.organizationId");
    expect(source).toContain("organization_id=${encodeURIComponent(selectedOrganizationId)}");
    expect(source).toContain("/api/companies${organizationQuery}");
    expect(source).toContain("/api/sites${organizationQuery}");
    expect(source).not.toContain("/api/companies?organization_id=${access.organizations");
    expect(source).not.toContain("/api/sites?organization_id=${access.organizations");
  });
});
