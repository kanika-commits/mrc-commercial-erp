import { describe, expect, it } from "vitest";
import { CompanyDeletionError, deleteCompanyRequest } from "../../lib/companyDeletion.ts";
import { removeCompanyById } from "../../lib/companyList.ts";

function response(body, ok, status) {
  return { ok, status, json: async () => body };
}

describe("company deletion flow", () => {
  it("sends the encoded scoped delete request and returns success", async () => {
    let request;
    const result = await deleteCompanyRequest("company/1", "token", "DELETE", async (input) => {
      request = input;
      return response({ success: true, deleted: true }, true, 200);
    });
    expect(request).toBe("/api/companies/company%2F1");
    expect(result.success).toBe(true);
  });

  it("sends the selected organization context with a platform-owner delete", async () => {
    let requestInit;
    await deleteCompanyRequest("c1", "token", "DELETE", async (_input, init) => {
      requestInit = init;
      return response({ success: true, deleted: true }, true, 200);
    }, "org-mrcg");
    expect(JSON.parse(String(requestInit.body))).toMatchObject({ organization_id: "org-mrcg" });
  });

  it("preserves useful authorization error text", async () => {
    await expect(deleteCompanyRequest("c1", "token", "DELETE", async () => response({ error: "Not authorized." }, false, 403)))
      .rejects.toMatchObject({ message: "Not authorized.", status: 403 });
  });

  it("reports dependency-blocked deletion details", async () => {
    await expect(deleteCompanyRequest("c1", "token", "DELETE", async () => response({ error: "Company cannot be deleted because it has linked records.", linked_counts: { sites: 2, work_orders: 1 } }, false, 409)))
      .rejects.toMatchObject({
        name: "CompanyDeletionError",
        status: 409,
        message: expect.stringContaining("sites (2)"),
      });
    expect(CompanyDeletionError).toBeDefined();
  });

  it("removes only the deleted company from the visible list after success", () => {
    const companies = [
      { id: "keep", company_name: "Keep" },
      { id: "delete", company_name: "Delete" },
    ];
    expect(removeCompanyById(companies, "delete")).toEqual([{ id: "keep", company_name: "Keep" }]);
  });
});
