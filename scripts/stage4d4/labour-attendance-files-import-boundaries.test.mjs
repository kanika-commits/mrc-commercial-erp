import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";

const state = { host: "a.example.test", userId: "user-a", deny: false, writes: [], rpcs: [], storage: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [], hr_employees: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site", status: "active" }],
  labour_site_attendance_policies: [{ organization_id: "org-a", company_id: null, site_id: "site-a", attendance_system: "standard", status: "active", effective_to: null }],
  labour_site_configurations: [], labour_organization_configurations: [], labour_attendance_periods: [{ id: "period-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-01-01", originating_attendance_system: "standard", status: "draft", summary: {} }],
  labour_attendance_submission_versions: [], labour_attendance: [], labour_attendance_day_locks: [], labour_daily_submissions: [], labour_wage_periods: [], labour_attendance_unlock_windows: [],
  labour_attendance_date_documents: [{ id: "doc-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_id: "period-a", attendance_date: "2026-01-01", storage_bucket: "labour-documents", storage_key: "org-a/site-a/standard-attendance/2026-01-01/period-a/a.pdf", original_file_name: "a.pdf", mime_type: "application/pdf", size_bytes: 3, is_active: true }],
  labour_attendance_import_batches: [{ id: "batch-a", organization_id: "org-a", selected_company_id: "company-a", selected_site_id: "site-a", selected_period_month: "2026-01-01", status: "uploaded", summary: {} }, { id: "batch-b", organization_id: "org-b", selected_company_id: "company-b", selected_site_id: "site-b", selected_period_month: "2026-01-01", status: "uploaded", summary: {} }],
  labour_attendance_import_rows: [{ id: "row-a", batch_id: "batch-a", organization_id: "org-a", source_row_number: 2, source_column: "1", labour_code: "A-001", worker_name: "A Worker", attendance_date: "2026-01-01", attendance_code: "P", normalized_data: { labour_code: "A-001", attendance_date: "2026-01-01", status: "present" }, matched_labour_worker_id: "worker-a", matched_deployment_id: "deployment-a", validation_status: "ready", selected_action: "import", execution_status: "pending", validation_errors: [], validation_warnings: [] }],
  labour_workers: [{ id: "worker-a", organization_id: "org-a", labour_code: "A-001", worker_name: "A Worker", status: "active" }],
  labour_deployments: [{ id: "deployment-a", organization_id: "org-a", labour_worker_id: "worker-a", company_id: "company-a", site_id: "site-a", contractor_profile_id: "contractor-a", work_order_id: "wo-a", effective_from: "2025-12-01", effective_to: null, status: "active" }],
  labour_import_batches: [{ id: "labour-batch-a", organization_id: "org-a", selected_company_id: "company-a", selected_site_id: "site-a", file_name: "a.xlsx", mapping: {}, status: "uploaded" }, { id: "labour-batch-b", organization_id: "org-b", selected_company_id: "company-b", selected_site_id: "site-b", file_name: "b.xlsx", mapping: {}, status: "uploaded" }],
  labour_import_rows: [{ id: "labour-row-a", batch_id: "labour-batch-a", organization_id: "org-a", source_row_number: 2, raw_data: {}, normalized_data: { worker_name: "A Worker", company_text: "A Company", site_text: "A Site", contractor_text: "A Vendor", trade: "Mason", date_of_joining: "2025-12-01", aadhaar_available: "No", no_aadhaar_reason: "Not available", work_order_id: "wo-a" }, matched_company_id: "company-a", matched_site_id: "site-a", matched_contractor_profile_id: "contractor-a", matched_work_order_id: "wo-a", matched_labour_worker_id: "worker-a", validation_status: "ready", selected_action: "skip", validation_errors: [], validation_warnings: [] }],
  labour_trades: [{ id: "trade-a", organization_id: "org-a", trade_name: "Mason", trade_code: "MASON", status: "active" }], labour_contractor_profiles: [{ id: "contractor-a", organization_id: "org-a", vendor_id: "vendor-a", company_id: "company-a", site_id: "site-a", contractor_code: "A-CON", contractor_status: "active", vendors: { id: "vendor-a", vendor_name: "A Vendor", status: "active" } }], vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "A Vendor", status: "active" }], work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "A-001", wo_type: "Commercial", status: "active", approval_status: "approved", is_deleted: false }], work_order_vendors: [{ work_order_id: "wo-a", vendor_id: "vendor-a" }],
};
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || [])); let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { if (mutation) mutation.filters.push({ key, values }); result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    is(key, value) { result = result.filter((row) => value === null ? valueAt(row, key) == null : valueAt(row, key) === value); return q; },
    not() { return q; }, or() { return q; },
    lte(key, value) { result = result.filter((row) => valueAt(row, key) <= value); return q; },
    gte(key, value) { result = result.filter((row) => valueAt(row, key) >= value); return q; },
    lt(key, value) { result = result.filter((row) => valueAt(row, key) < value); return q; },
    gt(key, value) { result = result.filter((row) => valueAt(row, key) > value); return q; },
    order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-new`, organization_id: "org-a" }, error: null }); },
    insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); result = Array.isArray(payload) ? payload : [{ ...payload, id: `${table}-new` }]; return q; },
    update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    upsert(payload) { mutation = { op: "upsert", table, payload, filters: [] }; state.writes.push(mutation); result = Array.isArray(payload) ? payload : [payload]; return q; },
    delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  }; return q;
}
const db = {
  from: query,
  rpc: async (name, args) => { state.rpcs.push({ name, args }); return { data: { id: "access-new", organization_id: "org-a" }, error: null }; },
  storage: { from: (bucket) => ({ createSignedUrl: async (key) => { state.storage.push({ op: "sign", bucket, key }); return { data: { signedUrl: `signed://${bucket}/${key}` }, error: null }; }, upload: async (key) => { state.storage.push({ op: "upload", bucket, key }); return { error: null }; }, remove: async (keys) => { state.storage.push({ op: "remove", bucket, keys }); return { error: null }; } }) },
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon"; process.env.PRIVATE_STORAGE_PROVIDER = "supabase";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/src/lib/googleDrive", () => ({ extractGoogleDriveFolderId: vi.fn((url) => String(url).match(/folders\/([A-Za-z0-9_-]+)/)?.[1] || ""), googleDriveFolderUrl: vi.fn((id) => `https://drive.google.com/drive/folders/${id}`), listDriveFolderFiles: vi.fn(async ({ folderId }) => ({ folder_id: folderId, folder_url: `https://drive.google.com/drive/folders/${folderId}`, folder_name: "A Folder", files: [{ file_id: "file-a", file_name: "a.pdf", mime_type: "application/pdf", size_bytes: 3 }] })), downloadDriveFile: vi.fn(async (input) => { state.driveDownloads = [...(state.driveDownloads || []), input]; return { base64: Buffer.from("synthetic-document").toString("base64"), file_name: "synthetic.pdf", mime_type: "application/pdf" }; }) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: state.userId, email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
beforeEach(() => { state.host = "a.example.test"; state.userId = "user-a"; state.deny = false; state.writes = []; state.rpcs = []; state.storage = []; state.driveDownloads = []; });

describe("Stage 4G-7G Labour attendance files and imports", () => {
  it("reads a same-tenant attendance PDF and signs only its organization-scoped key", async () => {
    const route = await import("../../app/api/labour/attendance/date-document/route.ts");
    const response = await route.GET(req("http://a.example.test/api/labour/attendance/date-document?organization_id=org-b&company_id=company-a&site_id=site-a&attendance_date=2026-01-01&open=true"));
    expect(response.status).toBe(200); expect(state.storage).toEqual([{ op: "sign", bucket: "labour-documents", key: rows.labour_attendance_date_documents[0].storage_key }]);
  });

  it("uploads and removes a same-tenant attendance PDF with organization-scoped metadata", async () => {
    const route = await import("../../app/api/labour/attendance/date-document/route.ts");
    const file = new File(["%PDF-synthetic"], "replacement.pdf", { type: "application/pdf" });
    const form = new FormData(); form.set("file", file); form.set("company_id", "company-a"); form.set("site_id", "site-a"); form.set("attendance_date", "2026-01-01"); form.set("backdated_reason", "Synthetic verification");
    expect((await route.POST(req("http://a.example.test", { method: "POST", body: form }))).status).toBe(200);
    const insert = state.writes.find((write) => write.table === "labour_attendance_date_documents" && write.op === "insert");
    expect(insert.payload.organization_id).toBe("org-a"); expect(insert.payload.period_id).toBe("period-a"); expect(insert.payload.storage_key).toMatch(/^org-a\/site-a\//);
    expect((await route.DELETE(req("http://a.example.test/api/labour/attendance/date-document?company_id=company-a&site_id=site-a&attendance_date=2026-01-01&backdated_reason=Synthetic%20verification", { method: "DELETE" }))).status).toBe(200);
    expect(state.storage.some((entry) => entry.op === "upload")).toBe(true); expect(state.storage.some((entry) => entry.op === "remove")).toBe(true);
  });

  it("uploads a same-tenant workbook and writes an organization-scoped batch and rows", async () => {
    const route = await import("../../app/api/labour/attendance-import/upload/route.ts");
    const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet("Attendance");
    sheet.addRow(["Labour Code", "Worker Name", "Attendance Date", "Status"]); sheet.addRow(["A-001", "A Worker", "2026-01-01", "P"]);
    const file = new File([await workbook.xlsx.writeBuffer()], "attendance.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const form = new FormData(); form.set("file", file); form.set("company_id", "company-a"); form.set("site_id", "site-a"); form.set("period_month", "2026-01-01");
    expect((await route.POST(req("http://a.example.test", { method: "POST", body: form }))).status).toBe(200);
    const batchInsert = state.writes.find((write) => write.table === "labour_attendance_import_batches" && write.op === "insert");
    const rowInsert = state.writes.find((write) => write.table === "labour_attendance_import_rows" && write.op === "insert");
    expect(batchInsert.payload.organization_id).toBe("org-a"); expect(rowInsert.payload[0].organization_id).toBe("org-a"); expect(rowInsert.payload[0].batch_id).toBe("labour_attendance_import_batches-new");
  });

  it("runs same-tenant import preview/report/mapping/row/validate/execute handlers", async () => {
    const preview = await import("../../app/api/labour/attendance-import/preview/route.ts");
    const report = await import("../../app/api/labour/attendance-import/report/route.ts");
    const mapping = await import("../../app/api/labour/attendance-import/mapping/route.ts");
    const row = await import("../../app/api/labour/attendance-import/rows/[rowId]/route.ts");
    const validate = await import("../../app/api/labour/attendance-import/validate/route.ts");
    const execute = await import("../../app/api/labour/attendance-import/execute/route.ts");
    expect((await preview.GET(req("http://a.example.test/api/labour/attendance-import/preview?batch_id=batch-a"))).status).toBe(200);
    expect((await report.GET(req("http://a.example.test/api/labour/attendance-import/report?batch_id=batch-a"))).status).toBe(200);
    expect((await mapping.PATCH(json("http://a.example.test", { batch_id: "batch-a", mapping: { labour_code: "A" } }))).status).toBe(200);
    expect((await row.PATCH(json("http://a.example.test", { selected_action: "import" }), { params: Promise.resolve({ rowId: "row-a" }) })).status).toBe(200);
    expect((await validate.POST(json("http://a.example.test", { batch_id: "batch-a" }))).status).toBe(200);
    expect((await execute.POST(json("http://a.example.test", { batch_id: "batch-a" }))).status).toBe(200);
    expect(state.writes.some((write) => write.table === "labour_attendance" && write.op === "upsert")).toBe(true);
  });

  it("rejects foreign batches, unknown host, and denied upload before writes/storage", async () => {
    const preview = await import("../../app/api/labour/attendance-import/preview/route.ts");
    const upload = await import("../../app/api/labour/attendance-import/upload/route.ts");
    expect((await preview.GET(req("http://a.example.test/api/labour/attendance-import/preview?batch_id=batch-b"))).status).toBe(404);
    state.host = "unknown.example.test";
    expect((await preview.GET(req("http://unknown.example.test/api/labour/attendance-import/preview?batch_id=batch-a"))).status).toBe(403);
    state.host = "a.example.test"; state.deny = true;
    const form = new FormData(); form.set("file", new File(["not-a-workbook"], "bad.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })); form.set("company_id", "company-a"); form.set("site_id", "site-a");
    expect((await upload.POST(req("http://a.example.test", { method: "POST", body: form }))).status).toBe(403);
    expect(state.writes).toEqual([]); expect(state.storage).toEqual([]); expect(state.rpcs).toEqual([]);
  });
  it("runs the real Labour import preview/report/mapping/row handlers only for the tenant-owned batch", async () => {
    const preview = await import("../../app/api/labour/import/preview/route.ts");
    const report = await import("../../app/api/labour/import/report/route.ts");
    const mapping = await import("../../app/api/labour/import/mapping/route.ts");
    const row = await import("../../app/api/labour/import/rows/[rowId]/route.ts");
    expect((await preview.GET(req("http://a.example.test/api/labour/import/preview?batch_id=labour-batch-a"))).status).toBe(200);
    expect((await report.GET(req("http://a.example.test/api/labour/import/report?batch_id=labour-batch-a"))).status).toBe(200);
    expect((await mapping.PATCH(json("http://a.example.test", { batch_id: "labour-batch-a", mapping: { worker_name: "Labour Name *" } }))).status).toBe(200);
    expect((await row.PATCH(json("http://a.example.test", { selected_action: "import" }), { params: Promise.resolve({ rowId: "labour-row-a" }) })).status).toBe(200);
    expect((await preview.GET(req("http://a.example.test/api/labour/import/preview?batch_id=labour-batch-b"))).status).toBe(404);
    const importWrites = state.writes.filter((write) => write.table === "labour_import_batches" || write.table === "labour_import_rows");
    expect(importWrites.some((write) => write.payload?.organization_id === "org-b" || write.filters?.some((filter) => filter.key === "id" && filter.value === "labour-batch-b"))).toBe(false);
  });
  it("uploads a Labour worker workbook into the verified tenant and blocks batch registration for a foreign organization", async () => {
    const upload = await import("../../app/api/labour/import/upload/route.ts");
    const workbook = new ExcelJS.Workbook(); const sheet = workbook.addWorksheet("Workers");
    sheet.addRow(["Labour Name *", "Company Name *", "Site Name *", "Contractor Name *", "Labour Category *", "Daily Rate *", "Effective / Joining Date *"]);
    sheet.addRow(["A Worker", "A Company", "A Site", "A Vendor", "Mason", "500", "2026-01-01"]);
    const form = new FormData(); form.set("organization_id", "org-a"); form.set("company_id", "company-a"); form.set("site_id", "site-a"); form.set("file", new File([await workbook.xlsx.writeBuffer()], "workers.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const uploaded = await upload.POST(req("http://a.example.test", { method: "POST", body: form }));
    expect(uploaded.status).toBe(200); expect(state.writes.find((write) => write.table === "labour_import_batches").payload.organization_id).toBe("org-a");
    const batchRegister = await import("../../app/api/labour/workers/batch-register/route.ts");
    const foreign = new FormData(); foreign.set("organization_id", "org-b"); foreign.set("company_id", "company-a"); foreign.set("site_id", "site-a"); foreign.set("vendor_id", "vendor-b"); foreign.set("effective_from", "2026-01-01"); foreign.set("rows", JSON.stringify([{ id: "row-b", worker_name: "B Worker", labour_trade_id: "trade-b" }]));
    const denied = await batchRegister.POST(req("http://a.example.test", { method: "POST", body: foreign }));
    expect(denied.status).toBe(403); expect(state.rpcs).toEqual([]);
  });
  it("successfully processes a same-tenant batch row through the real existing-worker registration path", async () => {
    const batchRegister = await import("../../app/api/labour/workers/batch-register/route.ts");
    const form = new FormData(); form.set("organization_id", "org-a"); form.set("company_id", "company-a"); form.set("site_id", "site-a"); form.set("vendor_id", "vendor-a"); form.set("work_order_id", "wo-a"); form.set("effective_from", "2026-01-01");
    form.set("rows", JSON.stringify([{ id: "row-a", existing_worker_id: "worker-a", worker_name: "A Worker", labour_trade_id: "trade-a" }]));
    const response = await batchRegister.POST(req("http://a.example.test", { method: "POST", body: form }));
    const body = await response.json();
    expect(response.status).toBe(200); expect(body.results).toEqual([expect.objectContaining({ id: "row-a", status: "success", action: "transferred", labour_worker_id: "worker-a" })]);
    expect(state.writes.some((write) => write.table === "labour_deployments" && write.payload?.organization_id === "org-a")).toBe(true);
  });
  it("completes folder verification, validation, and the safe existing-worker execute branch", async () => {
    const folder = await import("../../app/api/labour/import/folder/route.ts");
    const validate = await import("../../app/api/labour/import/validate/route.ts");
    const execute = await import("../../app/api/labour/import/execute/route.ts");
    expect((await folder.POST(json("http://a.example.test", { batch_id: "labour-batch-a", folder_url: "https://drive.google.com/drive/folders/folder-a" }))).status).toBe(200);
    expect((await validate.POST(json("http://a.example.test", { batch_id: "labour-batch-a" }))).status).toBe(200);
    expect((await execute.POST(json("http://a.example.test", { batch_id: "labour-batch-a" }))).status).toBe(200);
    expect(state.rpcs).toEqual([]);
    expect(state.driveDownloads).toEqual([]);
    const batchUpdates = state.writes.filter((write) => write.table === "labour_import_batches" && write.op === "update");
    expect(batchUpdates.some((write) => write.payload?.organization_id === "org-b")).toBe(false);
  });
  it("fails closed before registration or Drive download when a new-worker document lacks explicit tenant ownership", async () => {
    const execute = await import("../../app/api/labour/import/execute/route.ts");
    rows.labour_import_rows.push({
      id: "labour-row-document", batch_id: "labour-batch-a", organization_id: "org-a", source_row_number: 3,
      normalized_data: { worker_name: "New A Worker", company_text: "A Company", site_text: "A Site", contractor_text: "A Vendor", trade: "Mason", date_of_joining: "2025-12-01", aadhaar_available: "No", no_aadhaar_reason: "Not available", photo_drive_url: "https://drive.google.com/file/d/file-a/view", document_manifest: { photo_drive_url: { drive_file_id: "file-a", original_file_name: "photo.pdf" } } },
      matched_company_id: "company-a", matched_site_id: "site-a", matched_contractor_profile_id: "contractor-a", matched_work_order_id: "wo-a", matched_labour_worker_id: null,
      validation_status: "ready", selected_action: "create", execution_status: "pending", validation_errors: [], validation_warnings: [],
    });
    try {
      const response = await execute.POST(json("http://a.example.test", { batch_id: "labour-batch-a" }));
      expect(response.status).toBe(403); expect(await response.text()).toContain("explicitly verified organization-owned source");
      expect(state.driveDownloads).toEqual([]); expect(state.storage).toEqual([]); expect(state.rpcs).toEqual([]);
      expect(state.writes.some((write) => write.table === "labour_workers" || write.table === "labour_documents")).toBe(false);
    } finally {
      rows.labour_import_rows.pop();
    }
  });
});
