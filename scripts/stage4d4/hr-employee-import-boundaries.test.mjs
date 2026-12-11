import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";

const state = { host: "a.example.test", deny: false, writes: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active" }],
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [], user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }], companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", status: "active" }], sites: [{ id: "site-a", organization_id: "org-a", company_id: null, site_name: "A Site", status: "active" }], hr_departments: [{ id: "dept-a", organization_id: "org-a", department_name: "Engineering", status: "active" }], hr_designations: [{ id: "desig-a", organization_id: "org-a", department_id: "dept-a", designation_name: "Engineer", status: "active" }],
  employee_import_batches: [{ id: "batch-a", organization_id: "org-a", summary: {}, status: "ready" }, { id: "batch-b", organization_id: "org-b", summary: { secret: "B" }, status: "ready" }],
  employee_import_rows: [{ id: "row-a", batch_id: "batch-a", organization_id: "org-a", matched_company_id: "company-a", matched_site_id: "site-a", matched_department_id: "dept-a", matched_designation_id: "desig-a", source_row_number: 1, raw_data: { employee: "A" }, normalized_data: {}, validation_status: "ready", import_status: "pending", errors: [], warnings: [] }, { id: "row-b", batch_id: "batch-b", organization_id: "org-b", source_row_number: 1, raw_data: { employee: "B" }, normalized_data: { secret: "B" }, validation_status: "ready", import_status: "pending", errors: [], warnings: [] }, { id: "row-drive", batch_id: "batch-a", organization_id: "org-a", source_row_number: 2, raw_data: { pan_drive_url: "https://drive.google.com/file/d/foreign-file/view" }, normalized_data: {}, validation_status: "pending", import_status: "pending", errors: [], warnings: [] }],
  employee_document_import_batches: [{ id: "doc-batch-a", organization_id: "org-a", summary: {}, status: "uploaded" }, { id: "doc-batch-b", organization_id: "org-b", summary: { secret: "B" }, status: "uploaded" }],
  employee_document_import_rows: [{ id: "doc-row-a", batch_id: "doc-batch-a", source_row_number: 1, organization_id: "org-a", document_type: "PAN Card", drive_file_id: "foreign-file", execution_status: "pending", selected_action: "new_version" }, { id: "doc-row-b", batch_id: "doc-batch-b", source_row_number: 1, organization_id: "org-b", document_type: "Foreign", drive_file_id: "b-file", execution_status: "pending", selected_action: "new_version" }],
};
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = clone(rows[table] || []);
  const q = { select() { return q; }, eq(key, value) { result = result.filter((row) => valueAt(row, key) === value); return q; }, neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; }, in(key, values) { result = result.filter((row) => values.includes(valueAt(row, key))); return q; }, not() { return q; }, order() { return q; }, limit() { return q; }, range(from, to) { result = result.slice(from, to + 1); return q; }, update(payload) { state.writes.push({ table, op: "update", payload }); return q; }, insert(payload) { state.writes.push({ table, op: "insert", payload }); result = Array.isArray(payload) ? payload : [{ ...payload, id: `${table}-new` }]; return q; }, upsert(payload) { state.writes.push({ table, op: "upsert", payload }); result = Array.isArray(payload) ? payload : [payload]; return q; }, maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); }, single() { return Promise.resolve({ data: result[0] || { id: `${table}-new`, organization_id: "org-a" }, error: null }); }, then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); } };
  return q;
}
const db = { from: query, rpc: async (name) => name === "next_employee_code_for_organization" ? { data: "EMP-A-001", error: null } : { data: null, error: null } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
const provider = { calls: [] };
vi.mock("@/src/lib/googleDrive", () => ({
  extractGoogleDriveFileId: (value) => String(value).match(/\/d\/([^/]+)/)?.[1] || null,
  googleDriveFileUrl: (id) => `https://drive.google.com/file/d/${id}/view`,
  downloadDriveFile: vi.fn(async (input) => { provider.calls.push(input); return { file_id: input.fileId, mime_type: "application/pdf", file_name: "synthetic.pdf", size_bytes: 3, base64: "c3ludGhldGlj" }; }),
}));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: "user-a", email: "a@example.test", user_metadata: {} }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) }));
function req(url) { return new Request(url, { headers: { host: state.host, authorization: "Bearer synthetic" } }); }
beforeEach(() => { state.host = "a.example.test"; state.deny = false; state.writes = []; provider.calls = []; });

describe("Stage 4H-4 employee import batch boundaries", () => {
  it("returns only the tenant-owned employee import report", async () => {
    const report = await import("../../app/api/hr/employee-import/report/route.ts");
    const own = await report.GET(req("http://a.example.test/api/hr/employee-import/report?batch_id=batch-a"));
    expect(own.status).toBe(200);
    const body = await own.json();
    expect(body.batch.id).toBe("batch-a");
    expect(JSON.stringify(body)).not.toContain("secret");
    expect((await report.GET(req("http://a.example.test/api/hr/employee-import/report?batch_id=batch-b"))).status).toBe(404);
    const preview = await import("../../app/api/hr/employee-import/preview/route.ts");
    expect((await preview.GET(req("http://a.example.test/api/hr/employee-import/preview?batch_id=batch-a"))).status).toBe(200);
    const remaining = await import("../../app/api/hr/employee-import/remaining/route.ts");
    expect((await remaining.GET(req("http://a.example.test/api/hr/employee-import/remaining?batch_id=batch-a"))).status).toBe(200);
    const mapping = await import("../../app/api/hr/employee-import/mapping/route.ts");
    const mappingResponse = await mapping.PUT(new Request("http://a.example.test/api/hr/employee-import/mapping", { method: "PUT", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "batch-a", mapping: {} }) }));
    expect(mappingResponse.status).toBe(200);
    const rowRoute = await import("../../app/api/hr/employee-import/rows/[rowId]/route.ts");
    const foreignRow = await rowRoute.PUT(new Request("http://a.example.test/api/hr/employee-import/rows/row-b", { method: "PUT", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "batch-a", normalized_patch: {} }) }), { params: Promise.resolve({ rowId: "row-b" }) });
    expect(foreignRow.status).toBe(404);
    const validate = await import("../../app/api/hr/employee-import/validate/route.ts");
    const blocked = await validate.POST(new Request("http://a.example.test/api/hr/employee-import/validate", { method: "POST", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "batch-a" }) }));
    expect(blocked.status).toBe(503);
    expect(provider.calls).toHaveLength(0);
    const documentReport = await import("../../app/api/hr/employee-document-import/report/route.ts");
    expect((await documentReport.GET(req("http://a.example.test/api/hr/employee-document-import/report?batch_id=doc-batch-a"))).status).toBe(200);
    expect((await documentReport.GET(req("http://a.example.test/api/hr/employee-document-import/report?batch_id=doc-batch-b"))).status).toBe(404);
    const documentPreview = await import("../../app/api/hr/employee-document-import/preview/route.ts");
    expect((await documentPreview.GET(req("http://a.example.test/api/hr/employee-document-import/preview?batch_id=doc-batch-a"))).status).toBe(200);
    const documentRow = await import("../../app/api/hr/employee-document-import/rows/[rowId]/route.ts");
    const foreignDocumentRow = await documentRow.PUT(new Request("http://a.example.test/api/hr/employee-document-import/rows/doc-row-b", { method: "PUT", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "doc-batch-a", selected_action: "skip" }) }), { params: Promise.resolve({ rowId: "doc-row-b" }) });
    expect(foreignDocumentRow.status).toBe(404);
    const documentExecute = await import("../../app/api/hr/employee-document-import/execute/route.ts");
    const documentBlocked = await documentExecute.POST(new Request("http://a.example.test/api/hr/employee-document-import/execute", { method: "POST", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "doc-batch-a" }) }));
    expect(documentBlocked.status).toBe(200);
    expect(provider.calls).toHaveLength(0);
    state.host = "unknown.example.test";
    expect((await report.GET(req("http://unknown.example.test/api/hr/employee-import/report?batch_id=batch-a"))).status).toBe(403);
    state.host = "a.example.test";
    rows.organization_memberships[0].membership_status = "inactive";
    expect((await report.GET(req("http://a.example.test/api/hr/employee-import/report?batch_id=batch-a"))).status).toBe(403);
    rows.organization_memberships[0].membership_status = "active";
    rows.organization_memberships[0].organization_id = "org-b";
    expect((await report.GET(req("http://a.example.test/api/hr/employee-import/report?batch_id=batch-a"))).status).toBe(403);
    rows.organization_memberships[0].organization_id = "org-a";
    state.deny = true;
    expect((await report.GET(req("http://a.example.test/api/hr/employee-import/report?batch_id=batch-a"))).status).toBe(403);
  });

  it("uploads a same-tenant workbook and updates only its pending row", async () => {
    const upload = await import("../../app/api/hr/employee-import/upload/route.ts");
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Employees");
    sheet.addRow(["Employee Name", "Company Name", "Branch/Site Name", "Department Name", "Designation Name", "Joining Date"]);
    sheet.addRow(["A New Employee", "A Company", "A Site", "Engineering", "Engineer", "2026-01-01"]);
    const form = new FormData();
    form.set("file", new File([await workbook.xlsx.writeBuffer()], "employees.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const response = await upload.POST(new Request("http://a.example.test/api/hr/employee-import/upload", { method: "POST", headers: { host: state.host, authorization: "Bearer synthetic" }, body: form }));
    expect(response.status).toBe(200);
    const insertedBatch = state.writes.find((write) => write.table === "employee_import_batches" && write.op === "insert");
    expect(insertedBatch.payload.organization_id).toBe("org-a");

    const rowRoute = await import("../../app/api/hr/employee-import/rows/[rowId]/route.ts");
    const own = await rowRoute.PUT(new Request("http://a.example.test/api/hr/employee-import/rows/row-a", { method: "PUT", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "batch-a", normalized_patch: { employee_name: "A Corrected" } }) }), { params: Promise.resolve({ rowId: "row-a" }) });
    expect(own.status).toBe(200);
    const before = state.writes.length;
    const foreign = await rowRoute.PUT(new Request("http://a.example.test/api/hr/employee-import/rows/row-b", { method: "PUT", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "batch-a", normalized_patch: { employee_name: "B Leak" } }) }), { params: Promise.resolve({ rowId: "row-b" }) });
    expect(foreign.status).toBe(404);
    expect(state.writes.length).toBe(before);
  });

  it("uploads a same-tenant employee-document workbook without downloading any Drive file", async () => {
    const upload = await import("../../app/api/hr/employee-document-import/upload/route.ts");
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Documents");
    sheet.addRow(["Emp Id", "Name of Employee", "Site", "PAN Card Link"]);
    sheet.addRow(["A-001", "A Employee", "Site A", ""]);
    sheet.getCell("D2").value = { text: "A PAN", hyperlink: "https://drive.google.com/file/d/unverified/view" };
    const form = new FormData();
    form.set("company_id", "company-a"); form.set("site_id", "site-a");
    form.set("file", new File([await workbook.xlsx.writeBuffer()], "documents.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const response = await upload.POST(new Request("http://a.example.test/api/hr/employee-document-import/upload", { method: "POST", headers: { host: state.host, authorization: "Bearer synthetic" }, body: form }));
    expect(response.status).toBe(200);
    const insertedBatch = state.writes.find((write) => write.table === "employee_document_import_batches" && write.op === "insert");
    expect(insertedBatch.payload.organization_id).toBe("org-a");
    expect(provider.calls).toHaveLength(0);

    const documentValidate = await import("../../app/api/hr/employee-document-import/validate/route.ts");
    const validated = await documentValidate.POST(new Request("http://a.example.test/api/hr/employee-document-import/validate", { method: "POST", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "doc-batch-a" }) }));
    expect(validated.status).toBe(200);
    const documentMapping = await import("../../app/api/hr/employee-document-import/mapping/route.ts");
    const mapped = await documentMapping.PUT(new Request("http://a.example.test/api/hr/employee-document-import/mapping", { method: "PUT", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "doc-batch-a", mapping: { "PAN Card Link": { documentType: "PAN Card" } } }) }));
    expect(mapped.status).toBe(200);
    const documentRow = await import("../../app/api/hr/employee-document-import/rows/[rowId]/route.ts");
    const ownRow = await documentRow.PUT(new Request("http://a.example.test/api/hr/employee-document-import/rows/doc-row-a", { method: "PUT", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "doc-batch-a", selected_action: "skip" }) }), { params: Promise.resolve({ rowId: "doc-row-a" }) });
    expect(ownRow.status).toBe(200);
  });

  it("executes a valid non-Drive employee import with organization-scoped writes", async () => {
    rows.employee_import_rows[0].validation_status = "valid";
    rows.employee_import_rows[0].normalized_data = { employee_name: "A Imported", date_of_joining: "2026-01-01", status: "active" };
    const execute = await import("../../app/api/hr/employee-import/execute/route.ts");
    const response = await execute.POST(new Request("http://a.example.test/api/hr/employee-import/execute", { method: "POST", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ batch_id: "batch-a" }) }));
    expect(response.status, await response.clone().text()).toBe(200);
    expect(state.writes.some((write) => write.table === "hr_employees" && write.payload.organization_id === "org-a")).toBe(true);
    expect(provider.calls).toHaveLength(0);
  });
});
