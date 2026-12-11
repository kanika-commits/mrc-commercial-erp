import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", uploads: [], writes: [], roleCodes: ["super_admin"] };
const tables = {
  profiles: [{ id: "user-a", email: "a@test", full_name: "A User", status: "active" }],
  user_roles: [{ user_id: "user-a", role_id: "role-super" }],
  roles: [{ id: "role-super", role_code: "super_admin", status: "active" }],
  role_permissions: [{ role_id: "role-super", module_code: "invoices", action_code: "add", allowed: true }, { role_id: "role-super", module_code: "invoices", action_code: "delete", allowed: true }],
  user_permissions: [],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" }],
  organization_modules: [], labour_site_configurations: [], labour_organization_configurations: [], hr_employees: [],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", status: "active" }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "A-1", status: "active", approval_status: "approved" }, { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", wo_number: "B-1", status: "active", approval_status: "approved" }],
  work_order_vendors: [{ id: "link-a", work_order_id: "wo-a", vendor_id: "vendor-a" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a", status: "active" }, { id: "vendor-b", organization_id: "org-b", status: "active" }],
  invoices: [], invoice_documents: [], payments: [],
};
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function query(table) {
  let rows = clone(tables[table] || []); const filters = [];
  const q = {
    select() { return q; },
    eq(k, v) { filters.push([k, v]); rows = rows.filter((r) => r[k] === v); return q; },
    in(k, values) { filters.push([k, values]); rows = rows.filter((r) => values.includes(r[k])); return q; },
    order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); },
    single() {
      const row = rows[0] || { id: `new-${table}`, organization_id: "org-a" };
      return Promise.resolve({ data: row, error: null });
    },
    insert(value) { state.writes.push({ table, op: "insert", value, filters }); if (table === "invoices") tables.invoices.push({ ...value, id: "invoice-a" }); return q; },
    update(value) { state.writes.push({ table, op: "update", value, filters }); return q; },
    delete() { state.writes.push({ table, op: "delete", filters }); return q; },
    then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
  };
  return q;
}
const db = {
  from: query,
  auth: { getUser: vi.fn(async () => ({ data: { user: { id: "user-a", email: "a@test", user_metadata: {} } }, error: null })) },
  storage: { from: () => ({ upload: async (path) => { state.uploads.push(path); return { data: { path }, error: null }; }, remove: async () => ({ error: null }) }) },
};
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => ({ user: { id: "user-a", email: "a@test", user_metadata: {} }, roleCodes: state.roleCodes, permissions: [{ module_code: "invoices", action_code: "add", allowed: true }] })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
vi.mock("@/lib/fileOptimization", () => ({ optimizeUploadFile: vi.fn(async (buffer, mime) => ({ buffer, mimeType: mime })) }));
vi.mock("@/src/lib/googleDrive", () => ({ uploadDriveFile: vi.fn(async () => { throw new Error("Drive must not be called by invoice POST"); }) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
const request = (host, values) => { const form = new FormData(); for (const [key, value] of Object.entries(values)) form.append(key, value); form.append("invoice_file", new File(["pdf"], "invoice.pdf", { type: "application/pdf" })); return new Request(`http://${host}/api/invoices`, { method: "POST", headers: { host, authorization: "Bearer synthetic" }, body: form }); };
beforeEach(() => { state.host = "a.example.test"; state.uploads = []; state.writes = []; tables.invoices.splice(0); });

describe("Stage 4G-2A invoice creation", () => {
  it("creates a same-tenant invoice only after trusted host and membership resolution", async () => {
    const { POST } = await import("../../app/api/invoices/route.ts");
    const response = await POST(request(state.host, { work_order_id: "wo-a", vendor_id: "vendor-a", invoice_number: "INV-A", invoice_date: "2026-01-01", taxable_amount: "100", gst_rate: "18", gst_amount: "18", invoice_amount: "118" }));
    expect(response.status, await response.text()).toBe(200);
    const invoice = state.writes.find((write) => write.table === "invoices");
    expect(invoice.value).toMatchObject({ organization_id: "org-a", work_order_id: "wo-a", vendor_id: "vendor-a" });
    expect(state.uploads[0]).toMatch(/^org-a\/pending\/new-invoices\//);
  });

  it("rejects an unknown host before invoice or storage side effects", async () => {
    const { POST } = await import("../../app/api/invoices/route.ts");
    const response = await POST(request("unknown.example.test", { work_order_id: "wo-a", vendor_id: "vendor-a", invoice_number: "INV-X", invoice_date: "2026-01-01", taxable_amount: "100", gst_rate: "18" }));
    expect(response.status).toBe(403);
    expect(state.writes).toHaveLength(0);
    expect(state.uploads).toHaveLength(0);
  });

  it("rejects a foreign Work Order/vendor substitution before mutation", async () => {
    const { POST } = await import("../../app/api/invoices/route.ts");
    const response = await POST(request(state.host, { work_order_id: "wo-b", vendor_id: "vendor-b", invoice_number: "INV-B", invoice_date: "2026-01-01", taxable_amount: "100", gst_rate: "18" }));
    expect(response.status).toBe(403);
    expect(state.writes).toHaveLength(0);
    expect(state.uploads).toHaveLength(0);
  });

  it("keeps duplicate invoice detection inside the verified organization", async () => {
    tables.invoices.push({ id: "existing-a", organization_id: "org-a", vendor_id: "vendor-a", invoice_number: "INV-D", approval_status: "Pending" });
    const { POST } = await import("../../app/api/invoices/route.ts");
    const response = await POST(request(state.host, { work_order_id: "wo-a", vendor_id: "vendor-a", invoice_number: "inv-d", invoice_date: "2026-01-01", taxable_amount: "100", gst_rate: "18" }));
    expect(response.status, await response.text()).toBe(409);
    expect(state.writes).toHaveLength(0);
    expect(state.uploads).toHaveLength(0);
  });

  it("rejects a Work Order outside the actor's company/site assignment", async () => {
    tables.user_access_assignments[0].site_id = "different-site";
    const { resolveTenantContextForRequest } = await import("../../lib/serverTenantContext.ts");
    const context = await resolveTenantContextForRequest(db, request(state.host, { work_order_id: "wo-a", vendor_id: "vendor-a", invoice_number: "CTX", invoice_date: "2026-01-01", taxable_amount: "100", gst_rate: "18" }), { id: "user-a", email: "a@test" });
    expect(context.siteAccess).toEqual(["different-site"]);
    const { POST } = await import("../../app/api/invoices/route.ts");
    const response = await POST(request(state.host, { work_order_id: "wo-a", vendor_id: "vendor-a", invoice_number: "INV-S", invoice_date: "2026-01-01", taxable_amount: "100", gst_rate: "18" }));
    tables.user_access_assignments[0].site_id = "site-a";
    expect(response.status, await response.text()).toBe(403);
    expect(state.writes).toHaveLength(0);
    expect(state.uploads).toHaveLength(0);
  });

  it("updates an invoice only within the verified tenant", async () => {
    tables.invoices.push({ id: "invoice-update", organization_id: "org-a", work_order_id: "wo-a", vendor_id: "vendor-a", invoice_number: "INV-U", itc_status: "Pending" });
    const { PATCH } = await import("../../app/api/invoices/route.ts");
    const response = await PATCH(new Request("http://a.example.test/api/invoices?invoice_id=invoice-update", { method: "PATCH", headers: { host: "a.example.test", authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ action: "claimed" }) }));
    expect(response.status, await response.text()).toBe(200);
    expect(state.writes.some((write) => write.table === "invoices" && write.op === "update")).toBe(true);
  });

  it("deletes a same-tenant invoice and its owned temporary object", async () => {
    tables.invoices.push({ id: "invoice-delete", organization_id: "org-a", work_order_id: "wo-a", vendor_id: "vendor-a", invoice_number: "INV-X" });
    tables.invoice_documents.push({ id: "doc-delete", invoice_id: "invoice-delete", file_name: "x.pdf", file_url: "org-a/pending/invoice-delete/x.pdf" });
    const { DELETE } = await import("../../app/api/invoices/route.ts");
    const response = await DELETE(new Request("http://a.example.test/api/invoices?invoice_id=invoice-delete", { method: "DELETE", headers: { host: "a.example.test", authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ deletion_reason: "A sufficiently long reason" }) }));
    expect(response.status, await response.text()).toBe(200);
    expect(state.writes.some((write) => write.table === "invoices" && write.op === "delete")).toBe(true);
    expect(state.uploads).toHaveLength(0);
  });

  it("rejects foreign invoice deletion before storage or database cleanup", async () => {
    tables.invoices.push({ id: "invoice-foreign", organization_id: "org-b", work_order_id: "wo-b", vendor_id: "vendor-b", invoice_number: "INV-B" });
    const { DELETE } = await import("../../app/api/invoices/route.ts");
    const response = await DELETE(new Request("http://a.example.test/api/invoices?invoice_id=invoice-foreign", { method: "DELETE", headers: { host: "a.example.test", authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ deletion_reason: "A sufficiently long reason" }) }));
    expect(response.status).toBe(403);
    expect(state.writes).toHaveLength(0);
    expect(state.uploads).toHaveLength(0);
  });
});
