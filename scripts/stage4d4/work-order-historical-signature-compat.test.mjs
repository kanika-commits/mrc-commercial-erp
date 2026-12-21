import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import sharp from "sharp";

const ORG = "org-a";
const USER = "user-a";
const EMPLOYEE = "employee-a";
const SIGNATURE = "signature-a";
const WO = "wo-a";

const onePixelPng = fs.readFileSync("tmp/test-letterhead-fixture.png");

function makeDb({ signature = true, organizationId = ORG, signatureBytes = onePixelPng } = {}) {
  const rows = {
    work_orders: [{ id: WO, organization_id: ORG, company_id: "company-a", site_id: "site-a", pilot_vendor_id: null, wo_number: "WO/HIST/1", wo_date: "2026-12-18", wo_type: "service", status: "approved", approval_status: "approved", created_by: USER, approved_by_name: "Legacy Approver", approved_by_email: "legacy@example.test", total_basic_amount: 100, total_gst_amount: 18, total_amount: 118, standard_terms_snapshot: [], work_order_key_terms: "Historical terms", delivery_snapshot: {}, letterhead_snapshot: {} }],
    work_order_items: [{ item_header_snapshot: "Historical Item", description_snapshot: "Legacy item", unit_snapshot: "EA", mode_of_measurement_snapshot: "Each", quantity: 1, unit_rate: 100, gst_percent: 18, gst_amount: 18, line_total: 118, sort_order: 1 }],
    work_order_documents: [],
    companies: [{ id: "company-a", organization_id: ORG, company_name: "Legacy Company", status: "active" }],
    sites: [{ id: "site-a", organization_id: ORG, site_name: "Legacy Site" }],
    erp_audit_logs: [{ organization_id: ORG, record_id: WO, module_code: "work_orders", entity_type: "work_order", action: "approve", created_by: USER, created_by_name: "Legacy Approver", created_by_email: "legacy@example.test", created_at: "2026-12-18T00:00:00Z" }],
    hr_employee_user_links: [],
    profiles: [{ id: USER, email: "legacy@example.test" }],
    hr_employees: [{ id: EMPLOYEE, email: "legacy@example.test", employee_code: "LEG-001", employee_name: "Legacy Approver", organization_id: ORG, company: { company_name: "Legacy Company" }, site: { site_name: "Legacy Site" }, designation: { designation_name: "Approver" }, department: { department_name: "Projects" } }],
    employee_signature_profiles: signature ? [{ id: SIGNATURE, employee_id: EMPLOYEE, storage_provider: "supabase", storage_bucket: "employee-signatures", storage_key: "org-a/legacy-approver.png", initials: "LA", display_title: "Approved by Legacy Approver", is_active: true }] : [],
  };
  const db = {
    from(table) {
      let result = rows[table] || [];
      const q = {
        select() { return q; },
        eq(key, value) { result = result.filter((row) => row[key] === value); return q; },
        neq(key, value) { result = result.filter((row) => row[key] !== value); return q; },
        in() { return q; },
        order() { return q; },
        limit() { return q; },
        maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
        then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
      };
      if (table === "work_orders" && organizationId !== ORG) result = [];
      return q;
    },
    storage: { from() { return { download: async () => ({ data: new Blob([signatureBytes]), error: null }) }; } },
  };
  return db;
}

vi.mock("@/lib/serverProcurementAccess", () => ({ adminClient: vi.fn(() => makeDb()) }));

describe("historical Work Order signature compatibility", () => {
  it("renders a signed PDF using the legacy email-backed approver mapping", async () => {
    const { getEmployeeSignatureBlock } = await import("../../lib/hr/employeeSignature.ts");
    const block = await getEmployeeSignatureBlock(makeDb(), { userId: USER, organizationId: ORG, includeSignedUrl: false });
    expect(block?.storageBucket).toBe("employee-signatures");
    expect(block).toMatchObject({ employeeId: EMPLOYEE, storageKey: "org-a/legacy-approver.png" });
    const { renderApprovedWorkOrderPdfById } = await import("../../lib/workOrderApprovedPdf.server.ts");
    const pdf = await renderApprovedWorkOrderPdfById(makeDb(), WO, ORG);
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.byteLength).toBeGreaterThan(1000);
  });

  it("does not resolve a Work Order across organizations", async () => {
    const { renderApprovedWorkOrderPdfById } = await import("../../lib/workOrderApprovedPdf.server.ts");
    await expect(renderApprovedWorkOrderPdfById(makeDb({ organizationId: "org-b" }), WO, "org-b"))
      .rejects.toThrow("Work Order was not found");
  });

  it("renders a signed PDF from a supported WebP signature asset", async () => {
    const webp = await sharp(onePixelPng).webp().toBuffer();
    const { renderApprovedWorkOrderPdfById } = await import("../../lib/workOrderApprovedPdf.server.ts");
    const pdf = await renderApprovedWorkOrderPdfById(makeDb({ signatureBytes: webp }), WO, ORG);
    expect(Buffer.from(pdf).subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.byteLength).toBeGreaterThan(1000);
  });
});
