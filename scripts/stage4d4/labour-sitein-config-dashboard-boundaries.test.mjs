import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", userId: "user-a", deny: false, writes: [], rpcs: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }], organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }], organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }], user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [], user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", status: "active" }], sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site", status: "active" }],
  labour_site_attendance_policies: [{ id: "policy-a", organization_id: "org-a", company_id: null, site_id: "site-a", attendance_system: "site_in_engineer", status: "active", effective_to: null }], labour_site_configurations: [], labour_organization_configurations: [], labour_site_approval_layers: [], labour_site_override_authorities: [], labour_site_configuration_events: [],
  hr_employees: [{ id: "engineer-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", user_id: "user-a", employee_name: "A Engineer", status: "active" }], labour_workers: [{ id: "worker-a", organization_id: "org-a", labour_code: "A-001", worker_name: "A Worker", current_company_id: "company-a", current_site_id: "site-a", date_of_joining: "2025-01-01", created_at: "2025-01-01T00:00:00Z", status: "active" }, { id: "worker-b", organization_id: "org-b", labour_code: "B-001", worker_name: "B Worker", current_company_id: "company-b", current_site_id: "site-b", status: "active" }], labour_deployments: [{ id: "deployment-a", organization_id: "org-a", labour_worker_id: "worker-a", company_id: "company-a", site_id: "site-a", contractor_profile_id: null, work_order_id: null, labour_trade_id: null, commercial_model: "contract_basis", effective_from: "2025-01-01", effective_to: null, status: "active", labour_workers: { id: "worker-a", labour_code: "A-001", worker_name: "A Worker", date_of_joining: "2025-01-01", created_at: "2025-01-01T00:00:00Z", status: "active" } }], labour_site_in_engineer_assignments: [{ id: "assignment-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", site_in_date: "2026-01-01", engineer_employee_id: "engineer-a", labour_worker_id: "worker-a", deployment_id: "deployment-a", site_in_id: "sitein-a", status: "active", labour_site_ins: { id: "sitein-a", site_in_time: "08:00", status: "active" } }], labour_site_ins: [{ id: "sitein-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", labour_worker_id: "worker-a", deployment_id: "deployment-a", engineer_employee_id: "engineer-a", site_in_date: "2026-01-01", site_in_time: "08:00", status: "active", originating_attendance_system: "site_in_engineer" }], labour_attendance: [], labour_attendance_periods: [], labour_workers_status: [], labour_trades: [], labour_contractor_profiles: [], manpower_work_orders: [], work_orders: [], work_order_vendors: [], vendors: [], attendance_historical_access: [], erp_audit_logs: [], labour_daily_work_logs: [], labour_overtime_requests: [],
};
rows.labour_advances = [
  { id: "advance-a", organization_id: "org-a", labour_worker_id: "worker-a", company_id: "company-a", site_id: "site-a", advance_date: "2026-01-02", amount: 100, recovered_amount: 0, balance_amount: 100, status: "active", purpose: "A advance", labour_workers: { labour_code: "A-001", worker_name: "A Worker" }, labour_contractor_profiles: { vendors: { vendor_name: "A Vendor" } }, sites: { site_name: "A Site" } },
  { id: "advance-b", organization_id: "org-b", labour_worker_id: "worker-b", company_id: "company-b", site_id: "site-b", advance_date: "2026-01-02", amount: 900, recovered_amount: 0, balance_amount: 900, status: "active", purpose: "B advance", labour_workers: { labour_code: "B-001", worker_name: "B Worker" }, labour_contractor_profiles: { vendors: { vendor_name: "B Vendor" } }, sites: { site_name: "B Site" } },
];
rows.labour_deployments[0].labour_workers = { id: "worker-a", labour_code: "A-001", worker_name: "A Worker", father_or_husband_name: "A Father", status: "active", date_of_joining: "2025-01-01", created_at: "2025-01-01T00:00:00Z" };
rows.labour_deployments[0].labour_contractor_profiles = { id: "contractor-a", contractor_code: "A-CON", vendors: { vendor_name: "A Vendor" } };
rows.labour_deployments[0].labour_trades = { id: "trade-a", trade_name: "Mason", trade_code: "MASON" };
rows.labour_attendance = [{ id: "attendance-a", organization_id: "org-a", period_id: "period-a", labour_worker_id: "worker-a", attendance_date: "2026-01-01", first_half_present: true, second_half_present: true, overtime_minutes: 0, labour_workers: { id: "worker-a", labour_code: "A-001", worker_name: "A Worker" } }, { id: "attendance-b", organization_id: "org-b", period_id: "period-b", labour_worker_id: "worker-b", attendance_date: "2026-01-01", first_half_present: true, second_half_present: true, overtime_minutes: 0, labour_workers: { id: "worker-b", labour_code: "B-001", worker_name: "B Worker" } }];
rows.labour_attendance_periods.push({ id: "period-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-01-01", originating_attendance_system: "standard", status: "finalized", summary: {} }, { id: "period-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", period_month: "2026-01-01", originating_attendance_system: "standard", status: "finalized", summary: {} });
rows.labour_photo_evidence = [
  { id: "photo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", reference_type: "work_group", reference_id: "group-a", photo_type: "normal_work", version: 1, is_active: true, original_file_name: "a.jpg", mime_type: "image/jpeg", size_bytes: 10, checksum: "a", server_received_at: "2026-01-01T08:00:00Z", storage_bucket: "labour-documents", storage_key: "org-a/site-a/a.jpg", verification_metadata: null },
  { id: "photo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", work_date: "2026-01-01", reference_type: "work_group", reference_id: "group-b", photo_type: "normal_work", version: 1, is_active: true, original_file_name: "b.jpg", mime_type: "image/jpeg", size_bytes: 10, checksum: "b", server_received_at: "2026-01-01T08:00:00Z", storage_bucket: "labour-documents", storage_key: "org-b/site-b/b.jpg", verification_metadata: null },
];
rows.labour_work_groups = [{ id: "group-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", status: "active", sites: { site_name: "A Site" } }];
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) { let result = JSON.parse(JSON.stringify(rows[table] || [])); let mutation = null; const q = {
  select() { return q; }, eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; }, in(key, values) { if (mutation) mutation.filters.push({ key, values }); result = result.filter((row) => values.includes(valueAt(row, key))); return q; }, neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; }, is(key, value) { result = result.filter((row) => valueAt(row, key) == value); return q; }, not() { return q; }, or() { return q; }, lte(key, value) { result = result.filter((row) => valueAt(row, key) <= value); return q; }, gte(key, value) { result = result.filter((row) => valueAt(row, key) >= value); return q; }, gt(key, value) { result = result.filter((row) => valueAt(row, key) > value); return q; }, order() { return q; }, limit() { return q; }, range() { return q; },
  maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); }, single() { return Promise.resolve({ data: result[0] || { id: `${table}-new`, organization_id: "org-a" }, error: null }); }, insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); return q; }, upsert(payload) { mutation = { op: "upsert", table, payload, filters: [] }; state.writes.push(mutation); return q; }, update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; }, delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; }, then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
}; return q; }
const db = { from: query, rpc: async (name, args) => { state.rpcs.push({ name, args }); return { data: null, error: null }; }, storage: { from: () => ({}) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) })); vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: state.userId, email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) })); vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) })); vi.mock("@/lib/storage/privateStorage", () => ({ createPrivateStorageAdapter: vi.fn(() => ({ createSignedReadUrl: vi.fn(async ({ bucket, key }) => { state.storageReads = [...(state.storageReads || []), { bucket, key }]; return `signed://${bucket}/${key}`; }), upload: vi.fn(async ({ bucket, key, file }) => ({ provider: "supabase", bucket, key, originalFileName: file?.name || "evidence.jpg", mimeType: file?.type || "image/jpeg", sizeBytes: file?.size || 10, checksum: "synthetic-checksum" })), delete: vi.fn(async ({ bucket, key }) => { state.storageDeletes = [...(state.storageDeletes || []), { bucket, key }]; }) })), safeObjectKey: vi.fn((parts) => parts.join("/")) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); } function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); } const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.userId = "user-a"; state.deny = false; state.writes = []; state.rpcs = []; state.storageReads = []; state.storageDeletes = []; rows.organization_memberships[0].membership_status = "active"; });

describe("Stage 4G-7J Labour site-in/configuration/dashboard", () => {
  it("runs same-tenant site-in GET/PATCH, dashboard, configuration, policy, and lookup handlers", async () => {
    const siteIn = await import("../../app/api/labour/site-in/route.ts"); const dashboard = await import("../../app/api/labour/dashboard/route.ts"); const configuration = await import("../../app/api/labour/configuration/route.ts"); const policy = await import("../../app/api/labour/attendance-policy/route.ts"); const lookups = await import("../../app/api/labour/lookups/route.ts");
    const siteInGet = await siteIn.GET(req("http://a.example.test/api/labour/site-in?organization_id=org-a&company_id=company-a&site_id=site-a&site_in_date=2026-01-01")); expect(siteInGet.status).toBe(200);
    expect((await siteIn.PATCH(json("http://a.example.test", { site_in_id: "sitein-a", site_in_time: "08:15", reason: "Synthetic correction reason" }),)).status).toBe(200);
    expect((await dashboard.GET(req("http://a.example.test/api/labour/dashboard?organization_id=org-a&company_id=company-a&site_id=site-a&date=2026-01-01"))).status).toBe(200);
    expect((await configuration.GET(req("http://a.example.test/api/labour/configuration?organization_id=org-a&company_id=company-a&site_id=site-a"))).status).toBe(200);
    expect((await policy.GET(req("http://a.example.test/api/labour/attendance-policy?organization_id=org-a&company_id=company-a&site_id=site-a"))).status).toBe(200);
    expect((await lookups.GET(req("http://a.example.test/api/labour/lookups?purpose=labour_workspace&organization_id=org-a&company_id=company-a&site_id=site-a"))).status).toBe(200);
    expect(state.writes.some((write) => write.payload?.organization_id === "org-a" || write.filters?.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
  });
  it("successfully creates a same-tenant Site-In record with the real deployment checks", async () => {
    const siteIn = await import("../../app/api/labour/site-in/route.ts");
    rows.labour_site_ins = []; rows.labour_site_in_engineer_assignments = [];
    const response = await siteIn.POST(json("http://a.example.test", {
      organization_id: "org-a", company_id: "company-a", site_id: "site-a", labour_worker_id: "worker-a",
      site_in_date: "2026-01-01", site_in_time: "08:30",
    }));
    const responseBody = await response.text();
    expect(response.status, responseBody).toBe(200);
    expect(state.writes.some((write) => write.table === "labour_site_ins" && write.payload?.organization_id === "org-a" && write.payload?.deployment_id === "deployment-a")).toBe(true);
  });
  it("creates a same-tenant policy and rejects foreign or fail-closed contexts before side effects", async () => {
    const policy = await import("../../app/api/labour/attendance-policy/route.ts"); const dashboard = await import("../../app/api/labour/dashboard/route.ts"); const configuration = await import("../../app/api/labour/configuration/route.ts");
    const policyPost = await policy.POST(json("http://a.example.test", { organization_id: "org-a", company_id: "company-a", site_id: "site-a", attendance_system: "site_in_engineer", effective_from: "2026-02-01" })); expect(policyPost.status).toBe(200);
    const configurationPost = await configuration.POST(json("http://a.example.test", {
      organization_id: "org-a", company_id: "company-a", site_id: "site-a", attendance_system: "site_in_engineer",
      attendance_lock_hours: 8, approval_layer_count: 1, approval_layers: [{ stage_name: "Site Review", approver_user_id: "user-a" }],
    }));
    expect(configurationPost.status).toBe(200);
    expect(state.writes.some((write) => write.table === "labour_site_configurations" && write.payload?.organization_id === "org-a")).toBe(true);
    state.writes = []; state.host = "unknown.example.test"; expect((await dashboard.GET(req("http://unknown.example.test/api/labour/dashboard?company_id=company-a&site_id=site-a&date=2026-01-01"))).status).toBe(403);
    state.host = "a.example.test"; rows.organization_memberships[0].membership_status = "inactive"; expect((await policy.GET(req("http://a.example.test/api/labour/attendance-policy?company_id=company-a&site_id=site-a"))).status).toBe(403); rows.organization_memberships[0].membership_status = "active";
    state.deny = true; expect((await policy.POST(json("http://a.example.test", { company_id: "company-a", site_id: "site-a", attendance_system: "standard" }))).status).toBe(403); expect(state.writes).toEqual([]); expect(state.rpcs).toEqual([]);
  });
  it("scopes photo evidence listing and signed reads to the hostname tenant", async () => {
    const collection = await import("../../app/api/labour/photo-evidence/route.ts"); const detail = await import("../../app/api/labour/photo-evidence/[id]/route.ts");
    const list = await collection.GET(req("http://a.example.test/api/labour/photo-evidence?reference_type=work_group"));
    expect(list.status).toBe(200); expect((await list.json()).photos.map((photo) => photo.id)).toEqual(["photo-a"]);
    const own = await detail.GET(req("http://a.example.test/api/labour/photo-evidence/photo-a"), ctx("photo-a"));
    expect(own.status).toBe(200); expect(state.storageReads).toEqual([{ bucket: "labour-documents", key: "org-a/site-a/a.jpg" }]);
    const foreign = await detail.GET(req("http://a.example.test/api/labour/photo-evidence/photo-b"), ctx("photo-b"));
    expect(foreign.status).toBe(404); expect(state.storageReads).toHaveLength(1);
    const deleted = await detail.DELETE(req("http://a.example.test/api/labour/photo-evidence/photo-a"), ctx("photo-a"));
    expect(deleted.status).toBe(200); expect(state.storageDeletes).toEqual([{ bucket: "labour-documents", key: "org-a/site-a/a.jpg" }]);
    const foreignDelete = await detail.DELETE(req("http://a.example.test/api/labour/photo-evidence/photo-b"), ctx("photo-b"));
    expect(foreignDelete.status).toBe(404); expect(state.storageDeletes).toHaveLength(1);
  });
  it("uploads same-tenant Photo Evidence only after the owned parent is resolved", async () => {
    const collection = await import("../../app/api/labour/photo-evidence/route.ts");
    const form = new FormData(); form.set("file", new File(["synthetic-image"], "evidence.jpg", { type: "image/jpeg" })); form.set("reference_type", "work_group"); form.set("reference_id", "group-a"); form.set("photo_type", "normal_work");
    const response = await collection.POST(req("http://a.example.test", { method: "POST", body: form }));
    expect(response.status).toBe(200);
    const insert = state.writes.find((write) => write.table === "labour_photo_evidence" && write.op === "insert");
    expect(insert.payload.organization_id).toBe("org-a"); expect(insert.payload.storage_key).toMatch(/^org-a\/site-a\/2026-01-01\//);
  });
  it("runs Aadhaar OCR only after the hostname tenant and independent company/site checks pass", async () => {
    const route = await import("../../app/api/labour/workers/ocr/route.ts");
    const originalFetch = globalThis.fetch; process.env.GEMINI_API_KEY = "synthetic-key";
    globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ detections: [{ name: "A Worker", document_side: "front", father_or_husband_name: null, date_of_birth: null, year_of_birth: null, gender: null, aadhaar_number: null, address: null, needs_verification: true, verification_fields: [] }] }) }] } }] }), { status: 200, headers: { "content-type": "application/json" } });
    try {
      const form = new FormData(); form.set("organization_id", "org-a"); form.set("company_id", "company-a"); form.set("site_id", "site-a"); form.set("files", new File(["synthetic-pdf"], "aadhaar.pdf", { type: "application/pdf" }));
      const response = await route.POST(req("http://a.example.test", { method: "POST", body: form }));
      expect(response.status).toBe(200); expect((await response.json()).rows[0].status).toBe("extracted");
      state.host = "unknown.example.test"; const denied = await route.POST(req("http://unknown.example.test", { method: "POST", body: form })); expect(denied.status).toBe(403);
    } finally { globalThis.fetch = originalFetch; delete process.env.GEMINI_API_KEY; }
  });
  it("exports only the verified hostname tenant's worker records", async () => {
    const route = await import("../../app/api/labour/export/route.ts");
    const response = await route.GET(req("http://a.example.test/api/labour/export"));
    const csv = await response.text();
    expect(response.status).toBe(200); expect(csv).toContain("A Worker"); expect(csv).not.toContain("B Worker");
    state.host = "unknown.example.test";
    expect((await route.GET(req("http://unknown.example.test/api/labour/export"))).status).toBe(403);
  });
  it("exports only Organization A advances, muster, and approved attendance records", async () => {
    const advances = await import("../../app/api/labour/advances/export/route.ts");
    const muster = await import("../../app/api/labour/muster/export/route.ts");
    const approvals = await import("../../app/api/labour/approvals/export/route.ts");
    const advanceResponse = await advances.GET(req("http://a.example.test/api/labour/advances/export?company_id=company-a&site_id=site-a"));
    const advanceBody = await advanceResponse.text();
    expect(advanceResponse.status).toBe(200); expect(advanceBody).toContain("A Worker"); expect(advanceBody).not.toContain("B Worker"); expect(advanceBody).not.toContain("900");
    state.host = "unknown.example.test";
    expect((await advances.GET(req("http://unknown.example.test/api/labour/advances/export?company_id=company-a&site_id=site-a"))).status).toBe(403);
    state.host = "a.example.test"; state.deny = true;
    expect((await advances.GET(req("http://a.example.test/api/labour/advances/export?company_id=company-a&site_id=site-a"))).status).toBe(403);
    state.deny = false;
    const musterResponse = await muster.GET(req("http://a.example.test/api/labour/muster/export?company_id=company-a&site_id=site-a&month=2026-01"));
    const musterBody = await musterResponse.text();
    expect(musterResponse.status).toBe(200); expect(musterBody).toContain("A Worker"); expect(musterBody).not.toContain("B Worker");
    const approvalResponse = await approvals.GET(req("http://a.example.test/api/labour/approvals/export?period_id=period-a&attendance_date=2026-01-01&format=xlsx"));
    await approvalResponse.arrayBuffer();
    expect(approvalResponse.status).toBe(200); expect(approvalResponse.headers.get("content-type")).toContain("spreadsheet");
    state.host = "unknown.example.test";
    expect((await approvals.GET(req("http://unknown.example.test/api/labour/approvals/export?period_id=period-a&attendance_date=2026-01-01&format=xlsx"))).status).toBe(403);
    expect((await muster.GET(req("http://unknown.example.test/api/labour/muster/export?company_id=company-a&site_id=site-a&month=2026-01"))).status).toBe(403);
  });
  it("scopes overtime reads and mutations through the hostname tenant and parent attendance", async () => {
    rows.labour_attendance = [
      { id: "attendance-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", labour_worker_id: "worker-a", attendance_date: "2026-01-01", status: "present", contractor_profile_id: null },
      { id: "attendance-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", labour_worker_id: "worker-b", attendance_date: "2026-01-01", status: "present", contractor_profile_id: null },
    ];
    rows.labour_overtime_requests = [
      { id: "overtime-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", attendance_id: "attendance-a", labour_worker_id: "worker-a", proposed_minutes: 60, approved_minutes: null, reason: "A overtime", status: "draft", created_by: "user-a" },
      { id: "overtime-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", attendance_id: "attendance-b", labour_worker_id: "worker-b", proposed_minutes: 90, approved_minutes: null, reason: "B overtime", status: "draft", created_by: "user-b" },
    ];
    const route = await import("../../app/api/labour/overtime/route.ts");
    const listed = await route.GET(req("http://a.example.test/api/labour/overtime"));
    expect(listed.status).toBe(200);
    expect((await listed.json()).overtime_requests.map((row) => row.id)).toEqual(["overtime-a"]);
    state.writes = [];
    const created = await route.POST(json("http://a.example.test", { attendance_id: "attendance-a", proposed_minutes: 60, reason: "A overtime" }));
    expect(created.status).toBe(200);
    expect(state.writes.find((write) => write.table === "labour_overtime_requests").payload.organization_id).toBe("org-a");
    state.writes = [];
    const foreign = await route.PATCH(json("http://a.example.test", { id: "overtime-b", action: "approve" }, "PATCH"));
    expect(foreign.status).toBe(404);
    expect(state.writes).toEqual([]);
    const updated = await route.PATCH(json("http://a.example.test", { id: "overtime-a", action: "approve" }, "PATCH"));
    expect(updated.status).toBe(200);
    expect(state.writes.some((write) => write.table === "labour_overtime_requests" && write.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
    expect(state.writes.some((write) => write.table === "labour_attendance" && write.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
    state.writes = [];
    state.host = "unknown.example.test";
    expect((await route.POST(json("http://unknown.example.test", { attendance_id: "attendance-a", proposed_minutes: 60, reason: "blocked" }))).status).toBe(403);
    expect(state.writes).toEqual([]);
  });
  it("runs worker registration lookup only inside the hostname tenant", async () => {
    rows.labour_workers = [
      { id: "worker-a", organization_id: "org-a", worker_name: "A Worker", father_or_husband_name: "A Father", date_of_birth: "1990-01-01", status: "active", labour_code: "LAB000001", current_company_id: "company-a", current_site_id: "site-a" },
      { id: "worker-b", organization_id: "org-b", worker_name: "B Worker", father_or_husband_name: "B Father", date_of_birth: "1990-01-01", status: "active", labour_code: "LAB000001", current_company_id: "company-b", current_site_id: "site-b" },
    ];
    rows.labour_deployments = [];
    const route = await import("../../app/api/labour/workers/register/route.ts");
    const own = await route.GET(req("http://a.example.test/api/labour/workers/register?worker_name=A%20Worker&father_or_husband_name=A%20Father&date_of_birth=1990-01-01"));
    expect(own.status).toBe(200);
    expect((await own.json()).match.id).toBe("worker-a");
    state.host = "unknown.example.test";
    const denied = await route.GET(req("http://unknown.example.test/api/labour/workers/register?worker_name=A%20Worker&father_or_husband_name=A%20Father&date_of_birth=1990-01-01"));
    expect(denied.status).toBe(403);
  });
  it("scopes Daily Work reads and mutations to the hostname organization", async () => {
    rows.labour_contractor_profiles = [{ id: "contractor-a", organization_id: "org-a", vendor_id: "vendor-a", contractor_code: "A-CON", contractor_status: "active", vendors: { vendor_name: "A Vendor" } }];
    rows.labour_site_ins = [{ id: "sitein-work-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", site_in_date: "2026-01-01", contractor_profile_id: "contractor-a", status: "active" }];
    rows.role_permissions = [{ role_id: "role-a", module_code: "labour_work_logs", action_code: "view", allowed: true }, { role_id: "role-a", module_code: "labour_work_logs", action_code: "add", allowed: true }];
    rows.labour_daily_work_logs = [
      { id: "work-log-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", contractor_profile_id: "contractor-a", status: "draft", activity: "A work", labour_count: 1, quantity: 2, unit: "m2" },
      { id: "work-log-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", work_date: "2026-01-01", contractor_profile_id: "contractor-b", status: "draft", activity: "B work", labour_count: 1, quantity: 2, unit: "m2" },
    ];
    rows.labour_daily_work_engineer_assignments = [];
    const route = await import("../../app/api/labour/work-logs/route.ts");
    const query = "company_id=company-a&site_id=site-a&work_date=2026-01-01";
    const listed = await route.GET(req(`http://a.example.test/api/labour/work-logs?${query}`));
    expect(listed.status).toBe(200);
    expect((await listed.json()).work_logs.map((row) => row.id)).toEqual(["work-log-a"]);
    state.writes = [];
    const created = await route.POST(json("http://a.example.test", { organization_id: "org-a", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", contractor_profile_id: "contractor-a", work_type: "productive", work_description: "A output", labour_count: 1, quantity: 1, unit: "m2" }));
    expect(created.status).toBe(200);
    expect(state.writes.some((write) => write.table === "labour_daily_work_logs" && write.payload.organization_id === "org-a")).toBe(true);
    state.writes = [];
    const foreignPut = await route.PUT(json("http://a.example.test", { id: "work-log-b", contractor_profile_id: "contractor-a", work_type: "productive", work_description: "blocked", labour_count: 1, quantity: 1, unit: "m2" }, "PUT"));
    expect(foreignPut.status).toBe(404);
    expect(state.writes).toEqual([]);
    const assigned = await route.PATCH(json("http://a.example.test", { organization_id: "org-a", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", contractor_profile_id: "contractor-a", engineer_user_id: "user-a" }, "PATCH"));
    expect(assigned.status, await assigned.clone().text()).toBe(200);
    const deleted = await route.DELETE(req("http://a.example.test/api/labour/work-logs?id=work-log-a", { method: "DELETE" }));
    expect(deleted.status).toBe(200);
    state.writes = [];
    state.host = "unknown.example.test";
    expect((await route.POST(json("http://unknown.example.test", { company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", contractor_profile_id: "contractor-a", work_type: "productive", work_description: "blocked", labour_count: 1, quantity: 1, unit: "m2" }))).status).toBe(403);
    expect(state.writes).toEqual([]);
  });

  it("reads approval metadata and Engineer Daily rows only for Organization A", async () => {
    const approvals = await import("../../app/api/labour/approvals/route.ts");
    const engineerDaily = await import("../../app/api/labour/engineer-daily/route.ts");
    const approvalResponse = await approvals.GET(req("http://a.example.test/api/labour/approvals?metadata_only=true"));
    expect(approvalResponse.status, await approvalResponse.clone().text()).toBe(200);
    const approvalBody = await approvalResponse.json();
    expect(JSON.stringify(approvalBody)).not.toContain("org-b");
    const engineerResponse = await engineerDaily.GET(req("http://a.example.test/api/labour/engineer-daily?organization_id=org-a&company_id=company-a&site_id=site-a&work_date=2026-01-01&engineer_employee_id=engineer-a"));
    expect(engineerResponse.status, await engineerResponse.clone().text()).toBe(200);
    expect(JSON.stringify(await engineerResponse.json())).not.toContain("B Worker");
  });

  it("saves a same-tenant Engineer Daily attendance draft", async () => {
    rows.labour_contractor_profiles = [{ id: "contractor-a", organization_id: "org-a", vendor_id: "vendor-a", contractor_code: "A-CON", contractor_status: "active", vendors: { vendor_name: "A Vendor" } }];
    rows.labour_site_in_engineer_assignments = [{ id: "assignment-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", site_in_date: "2026-01-01", engineer_employee_id: "engineer-a", engineer_user_id: "user-a", labour_worker_id: "worker-a", deployment_id: "deployment-a", site_in_id: "sitein-a", contractor_profile_id: "contractor-a", status: "active", hr_employees: { id: "engineer-a", employee_name: "A Engineer", user_id: "user-a", status: "active" } }];
    rows.labour_deployments = [{ id: "deployment-a", organization_id: "org-a", labour_worker_id: "worker-a", company_id: "company-a", site_id: "site-a", contractor_profile_id: "contractor-a", effective_from: "2025-01-01", effective_to: null, status: "active", labour_workers: { id: "worker-a", labour_code: "A-001", worker_name: "A Worker", status: "active", date_of_joining: "2025-01-01" }, labour_contractor_profiles: { id: "contractor-a", contractor_code: "A-CON", vendors: { vendor_name: "A Vendor" } } }];
    rows.labour_deployments[0].contractor_profile_id = "contractor-a";
    rows.labour_attendance_periods = [];
    const route = await import("../../app/api/labour/engineer-daily/route.ts");
    const response = await route.POST(json("http://a.example.test", {
      action: "save_draft", organization_id: "org-a", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", contractor_profile_id: "contractor-a", engineer_employee_id: "engineer-a", engineer_user_id: "user-a",
      rows: [{ labour_worker_id: "worker-a", first_half_present: true, second_half_present: true, overtime_minutes: 0, bonus_minutes: 0, remarks: "A draft" }], groups: [], deleted_group_ids: [],
    }));
    expect(response.status, await response.clone().text()).toBe(200);
    expect(state.writes.some((write) => write.table === "labour_attendance" && write.payload?.some?.((row) => row.organization_id === "org-a"))).toBe(true);
  });

  it("submits a same-tenant Labour approval package with organization-scoped records", async () => {
    rows.labour_contractor_profiles = [{ id: "contractor-a", organization_id: "org-a", vendor_id: "vendor-a", contractor_code: "A-CON", contractor_status: "active", vendors: { vendor_name: "A Vendor" } }];
    rows.labour_site_ins = [{ id: "sitein-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", labour_worker_id: "worker-a", deployment_id: "deployment-a", engineer_employee_id: "engineer-a", site_in_date: "2026-01-01", contractor_profile_id: "contractor-a", site_in_time: "08:00", status: "active", originating_attendance_system: "site_in_engineer" }];
    rows.labour_attendance = [{ id: "attendance-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", labour_worker_id: "worker-a", contractor_profile_id: "contractor-a", site_in_id: "sitein-a", attendance_date: "2026-01-01", first_half_present: true, second_half_present: true, status: "present", labour_workers: { id: "worker-a", labour_code: "A-001", worker_name: "A Worker" } }];
    rows.labour_daily_work_logs = [{ id: "work-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", contractor_profile_id: "contractor-a", work_date: "2026-01-01", status: "draft", work_type: "non_productive", activity: "A work", quantity: 1, unit: "day" }];
    const route = await import("../../app/api/labour/approvals/route.ts");
    const response = await route.POST(json("http://a.example.test", { organization_id: "org-a", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", contractor_profile_id: "contractor-a", remarks: "A approval package" }));
    expect(response.status, await response.clone().text()).toBe(200);
    expect(state.writes.some((write) => write.table === "labour_daily_submissions" && write.payload?.organization_id === "org-a")).toBe(true);
  });

  it("approves an owned Labour package and rejects a foreign package before mutation", async () => {
    rows.labour_daily_submissions = [
      { id: "submission-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", contractor_profile_id: "contractor-a", work_date: "2026-01-01", status: "pending_pm_approval", submission_version: 1, snapshot: { attendance_rows: [], work_logs: [] } },
      { id: "submission-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", contractor_profile_id: "contractor-b", work_date: "2026-01-01", status: "pending_pm_approval", submission_version: 1, snapshot: {} },
    ];
    const route = await import("../../app/api/labour/approvals/route.ts");
    const own = await route.PATCH(json("http://a.example.test", { id: "submission-a", action: "pm_approve", remarks: "A approved" }, "PATCH"));
    expect(own.status, await own.clone().text()).toBe(200);
    state.writes = [];
    const foreign = await route.PATCH(json("http://a.example.test", { id: "submission-b", action: "pm_approve", remarks: "B blocked" }, "PATCH"));
    expect(foreign.status).toBe(404);
    expect(state.writes).toEqual([]);
  });

});
