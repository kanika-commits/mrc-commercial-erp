import { describe, expect, it } from "vitest";
import { validateSubmittedUserScope } from "../../lib/adminUserScope.ts";

function adminFor({ companies = [], sites = [] } = {}) {
  return {
    from(table) {
      const result = table === "companies" ? companies : sites;
      const query = {
        select() { return query; },
        in() { return query; },
        then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
      };
      return query;
    },
  };
}

describe("Add/Edit User site ownership", () => {
  it("allows zero sites", async () => {
    await expect(validateSubmittedUserScope(adminFor(), null, {
      organizationIds: ["org-a"], companyIds: [], siteIds: [],
    })).resolves.toEqual({ allowed: true });
  });

  it("allows one site owned by the selected organization and company", async () => {
    await expect(validateSubmittedUserScope(adminFor({
      companies: [{ id: "company-a", organization_id: "org-a" }],
      sites: [{ id: "site-a", organization_id: "org-a", company_id: "company-a" }],
    }), null, {
      organizationIds: ["org-a"], companyIds: ["company-a"], siteIds: ["site-a"],
    })).resolves.toEqual({ allowed: true });
  });

  it("rejects a cross-organization site for Platform Owner and tenant actors", async () => {
    const input = { organizationIds: ["org-a"], companyIds: ["company-a"], siteIds: ["site-b"] };
    const admin = adminFor({
      companies: [{ id: "company-a", organization_id: "org-a" }],
      sites: [{ id: "site-b", organization_id: "org-b", company_id: "company-b" }],
    });
    await expect(validateSubmittedUserScope(admin, null, input)).resolves.toMatchObject({ allowed: false });
    await expect(validateSubmittedUserScope(admin, ["org-a"], input)).resolves.toMatchObject({ allowed: false });
  });
});
