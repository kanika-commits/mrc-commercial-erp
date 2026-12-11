import { describe, expect, it, vi } from "vitest";

const state = { siteFilters: [], rendered: 0 };
const db = {
  from(table) {
    let rows = table === "work_orders"
      ? [{ id: "wo-a", organization_id: "org-a", company_id: "legacy-company", site_id: "site-a", approval_status: "pending", wo_number: "A/WO/1", delivery_snapshot: {}, standard_terms_snapshot: "[]" }]
      : table === "companies"
        ? [{ id: "company-a", organization_id: "org-a", company_name: "A Company" }]
        : table === "sites"
          ? [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site" }]
          : [];
    const q = {
      select() { return q; },
      eq(key, value) { if (table === "sites") state.siteFilters.push([key, value]); rows = rows.filter((row) => row[key] === value); return q; },
      order() { return q; },
      maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); },
      then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
    };
    return q;
  },
};

vi.mock("@/lib/serverPermissions", () => ({ requireAnyPermission: vi.fn(async () => ({ user: { id: "user-a" }, permissions: [], roleCodes: [] })) }));
vi.mock("@/lib/serverTenantContext", () => ({ resolveTenantContextForRequest: vi.fn(async () => ({ organizationId: "org-a" })) }));
vi.mock("@/lib/serverProcurementAccess", () => ({ adminClient: vi.fn(() => db) }));
vi.mock("@/app/api/approvals/_shared", () => ({ canAny: vi.fn(() => false), loadApprovalScope: vi.fn(async () => ({ assignments: { companyIds: [], siteIds: [] } })) }));
vi.mock("@/lib/workOrderPdfRenderer.server", () => ({ loadWorkOrderLetterheadAssets: vi.fn(async () => ({})), renderWorkOrderPdf: vi.fn(async () => { state.rendered += 1; return new Uint8Array([37, 80, 68, 70]); }) }));
vi.mock("@/lib/workOrderPdfPackage.server", () => ({ addWorkOrderDraftWatermark: vi.fn(async (value) => value), addWorkOrderPackagePageNumbers: vi.fn(async (value) => value) }));
vi.mock("@/lib/workOrderApprovedPdf.server", () => ({ renderApprovedWorkOrderPdfById: vi.fn(async () => new Uint8Array([37, 80, 68, 70])) }));

describe("Work Order generated PDF organization/site boundary", () => {
  it("allows an organization-owned Site with a legacy company_id mismatch", async () => {
    const route = await import("../../app/api/work-orders/[id]/generated-pdf/route.ts");
    const response = await route.GET(new Request("http://a.example.test/api/work-orders/wo-a"), { params: Promise.resolve({ id: "wo-a" }) });
    expect(response.status).toBe(200);
    expect(state.siteFilters).toContainEqual(["organization_id", "org-a"]);
    expect(state.siteFilters).not.toContainEqual(["company_id", "company-a"]);
    expect(state.rendered).toBe(1);
  });

  it("does not render a foreign Work Order", async () => {
    const route = await import("../../app/api/work-orders/[id]/generated-pdf/route.ts");
    const response = await route.GET(new Request("http://a.example.test/api/work-orders/wo-b"), { params: Promise.resolve({ id: "wo-b" }) });
    expect(response.status).toBe(404);
    expect(state.rendered).toBe(1);
  });
});
