import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { signed: [], host: "a.example.test", writes: [], denied: false };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", is_primary: true, slug: "a" }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  organization_modules: [],
  profiles: [{ id: "user-a", email: "a@example.test", full_name: "A User", status: "active" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin" }],
  role_permissions: [], user_permissions: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  work_orders: [
    { id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "WO-A" },
    { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", wo_number: "WO-B" },
  ],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", company_code: "A" }, { id: "company-b", organization_id: "org-b", company_name: "B Company", company_code: "B" }],
  sites: [{ id: "site-a", organization_id: "org-a", site_name: "A Site", site_code: "A" }, { id: "site-b", organization_id: "org-b", site_name: "B Site", site_code: "B" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "A Vendor" }, { id: "vendor-b", organization_id: "org-b", vendor_name: "B Vendor" }],
  work_order_vendors: [{ id: "link-a", work_order_id: "wo-a", vendor_id: "vendor-a", vendor_role: "Main", is_primary: true }, { id: "link-b", work_order_id: "wo-b", vendor_id: "vendor-b", vendor_role: "Main", is_primary: true }],
  invoices: [
    { id: "invoice-a", organization_id: "org-a", work_order_id: "wo-a", vendor_id: "vendor-a", invoice_number: "INV-A", invoice_date: "2026-01-01", itc_status: "pending", invoice_amount: 100 },
    { id: "invoice-b", organization_id: "org-b", work_order_id: "wo-b", vendor_id: "vendor-b", invoice_number: "INV-B-SECRET", invoice_date: "2026-01-01", itc_status: "pending", invoice_amount: 900 },
  ],
  invoice_documents: [{ id: "invoice-doc-a", invoice_id: "invoice-a", file_name: "a.pdf", file_url: "org-a/invoice-a/a.pdf", uploaded_at: "2026-01-01" }, { id: "invoice-doc-b", invoice_id: "invoice-b", file_name: "b-secret.pdf", file_url: "org-b/invoice-b/b.pdf", uploaded_at: "2026-01-01" }],
  ra_bills: [
    { id: "ra-a", organization_id: "org-a", work_order_id: "wo-a", vendor_id: "vendor-a", ra_number: "RA-A", ra_date: "2026-01-01", gross_amount: 100, net_amount: 100, approval_status: "approved", status: "Approved", created_at: "2026-01-01" },
    { id: "ra-b", organization_id: "org-b", work_order_id: "wo-b", vendor_id: "vendor-b", ra_number: "RA-B-SECRET", ra_date: "2026-01-01", gross_amount: 900, net_amount: 900, approval_status: "approved", status: "Approved", created_at: "2026-01-01" },
  ],
  ra_bill_documents: [{ id: "ra-doc-a", ra_bill_id: "ra-a", file_name: "ra-a.pdf", file_url: "org-a/ra-a/a.pdf", uploaded_at: "2026-01-01" }, { id: "ra-doc-b", ra_bill_id: "ra-b", file_name: "ra-b-secret.pdf", file_url: "org-b/ra-b/b.pdf", uploaded_at: "2026-01-01" }],
  credit_notes: [
    { id: "credit-a", organization_id: "org-a", work_order_id: "wo-a", vendor_id: "vendor-a", credit_note_number: "CN-A", approval_status: "Pending", created_at: "2026-01-01" },
    { id: "credit-b", organization_id: "org-b", work_order_id: "wo-b", vendor_id: "vendor-b", credit_note_number: "CN-B-SECRET", approval_status: "Pending", created_at: "2026-01-01" },
  ],
  credit_note_documents: [{ id: "credit-doc-a", credit_note_id: "credit-a", file_name: "credit-a.pdf", file_url: "org-a/credit-a/a.pdf", uploaded_at: "2026-01-01" }, { id: "credit-doc-b", credit_note_id: "credit-b", file_name: "credit-b-secret.pdf", file_url: "org-b/credit-b/b.pdf", uploaded_at: "2026-01-01" }],
  work_order_drive_folders: [{ work_order_id: "wo-a", organization_id: "org-a", debit_notes_folder_id: "drive-a" }],
};
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = clone(rows[table] || []);
  let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    ilike(key, pattern) { const needle = String(pattern).replaceAll("%", "").toLowerCase(); result = result.filter((row) => String(valueAt(row, key) || "").toLowerCase().includes(needle)); return q; },
    or() { return q; },
    order(key, options = {}) { result.sort((a, b) => options.ascending ? String(a[key]).localeCompare(String(b[key])) : String(b[key]).localeCompare(String(a[key]))); return q; },
    range(from, to) { result = result.slice(from, to + 1); return q; },
    limit(value) { result = result.slice(0, value); return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    insert(payload) { mutation = { table, op: "insert", payload, filters: [] }; state.writes.push(mutation); result = [{ ...payload, id: payload.id || `${table}-new` }]; return q; },
    update(payload) { mutation = { table, op: "update", payload, filters: [] }; state.writes.push(mutation); return q; },
    delete() { mutation = { table, op: "delete", filters: [] }; state.writes.push(mutation); return q; },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-new` }, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}
const db = { from: query, storage: { from: () => ({ createSignedUrl: vi.fn(async (path) => { state.signed.push(path); return { data: { signedUrl: `https://signed.invalid/${path}` }, error: null }; }), upload: vi.fn(async () => ({ error: null })), download: vi.fn(async () => ({ data: new Blob(["synthetic"]), error: null })), remove: vi.fn(async () => ({ error: null })) }) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requireAnyPermission: vi.fn(async () => ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] })), requirePermission: vi.fn(async () => state.denied ? { response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) } : ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] })) }));
vi.mock("@/lib/serverDeleteAudit", () => ({ requireDeletePermission: vi.fn(async () => ({})) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => undefined) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
beforeEach(() => { state.host = "a.example.test"; state.signed = []; state.writes = []; state.denied = false; });

describe("Finance read and signed-document boundaries", () => {
  it("keeps invoice ITC/register data within Organization A", async () => {
    const itc = await import("../../app/api/invoices/itc/route.ts");
    const register = await import("../../app/api/invoices/register/route.ts");
    const itcResponse = await itc.GET(req("http://a.example.test/api/invoices/itc"));
    const itcBody = await itcResponse.json();
    expect(itcResponse.status).toBe(200);
    expect(itcBody.invoices.map((row) => row.id)).toEqual(["invoice-a"]);
    expect(JSON.stringify(itcBody)).not.toContain("INV-B-SECRET");
    const registerResponse = await register.GET(req("http://a.example.test/api/invoices/register"));
    const registerBody = await registerResponse.json();
    expect(registerResponse.status).toBe(200);
    expect(registerBody.rows.map((row) => row.id)).toEqual(["invoice-a"]);
  });

  it("signs only same-tenant invoice and RA Bill documents", async () => {
    const invoiceDocs = await import("../../app/api/invoices/documents/route.ts");
    const raDocs = await import("../../app/api/ra-bills/documents/route.ts");
    expect((await invoiceDocs.GET(req("http://a.example.test/api/invoices/documents?invoice_id=invoice-a"))).status).toBe(200);
    expect((await raDocs.GET(req("http://a.example.test/api/ra-bills/documents?ra_bill_id=ra-a"))).status).toBe(200);
    expect(state.signed).toEqual(["org-a/invoice-a/a.pdf", "org-a/ra-a/a.pdf"]);
    const before = state.signed.length;
    expect((await invoiceDocs.GET(req("http://a.example.test/api/invoices/documents?invoice_id=invoice-b"))).status).toBe(403);
    expect((await raDocs.GET(req("http://a.example.test/api/ra-bills/documents?ra_bill_id=ra-b"))).status).toBe(403);
    expect(state.signed.length).toBe(before);
  });

  it("resolves only the authorized Work Order vendor", async () => {
    const route = await import("../../app/api/ra-bills/work-order-vendor/route.ts");
    const own = await route.GET(req("http://a.example.test/api/ra-bills/work-order-vendor?work_order_id=wo-a"));
    expect(own.status).toBe(200);
    expect((await own.json()).vendor_id).toBe("vendor-a");
    expect((await route.GET(req("http://a.example.test/api/ra-bills/work-order-vendor?work_order_id=wo-b"))).status).toBe(403);
  });

  it("keeps Credit Note list and document signing within Organization A", async () => {
    const notes = await import("../../app/api/credit-notes/route.ts");
    const documents = await import("../../app/api/credit-notes/documents/route.ts");
    const list = await notes.GET(req("http://a.example.test/api/credit-notes"));
    const body = await list.json();
    expect(list.status).toBe(200);
    expect(body.notes.map((row) => row.id)).toEqual(["credit-a"]);
    expect(JSON.stringify(body)).not.toContain("CN-B-SECRET");
    expect((await documents.GET(req("http://a.example.test/api/credit-notes/documents?credit_note_id=credit-a"))).status).toBe(200);
    expect(state.signed).toContain("org-a/credit-a/a.pdf");
    const before = state.signed.length;
    expect((await documents.GET(req("http://a.example.test/api/credit-notes/documents?credit_note_id=credit-b"))).status).toBe(403);
    expect(state.signed.length).toBe(before);
  });

  it("rejects foreign Credit Note create/review/edit/delete before mutation", async () => {
    const route = await import("../../app/api/credit-notes/route.ts");
    const form = new FormData();
    form.set("work_order_id", "wo-b"); form.set("credit_note_number", "CN-FOREIGN"); form.set("credit_note_date", "2026-01-01"); form.set("credit_note_type", "Adjustment"); form.set("reason", "Foreign tenant attempt"); form.set("gross_amount", "10");
    const foreignCreate = new Request("http://a.example.test/api/credit-notes", { method: "POST", headers: { host: "a.example.test", authorization: "Bearer synthetic" }, body: form });
    expect((await route.POST(foreignCreate)).status).toBe(404);
    expect([400, 404]).toContain((await route.PATCH(req("http://a.example.test/api/credit-notes?credit_note_id=credit-b", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "approved" }) }))).status);
    expect((await route.PUT(req("http://a.example.test/api/credit-notes?credit_note_id=credit-b", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ credit_note_number: "CN-B", credit_note_date: "2026-01-01", credit_note_type: "Adjustment", reason: "Foreign edit attempt", gross_amount: 10 }) }))).status).toBe(404);
    expect([400, 404]).toContain((await route.DELETE(req("http://a.example.test/api/credit-notes?credit_note_id=credit-b", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "Foreign delete attempt" }) }))).status);
    expect(state.writes).toEqual([]);
  });

  it("completes same-tenant create, edit, approval, and delete mutations", async () => {
    const route = await import("../../app/api/credit-notes/route.ts");
    const form = new FormData();
    form.set("work_order_id", "wo-a"); form.set("vendor_id", "vendor-a"); form.set("credit_note_number", "CN-A-NEW"); form.set("credit_note_date", "2026-01-01"); form.set("credit_note_type", "Adjustment"); form.set("reason", "Same tenant synthetic create"); form.set("gross_amount", "10");
    const created = await route.POST(new Request("http://a.example.test/api/credit-notes", { method: "POST", headers: { host: "a.example.test", authorization: "Bearer synthetic" }, body: form }));
    expect(created.status).toBe(200);
    expect(state.writes.find((write) => write.table === "credit_notes" && write.op === "insert").payload.organization_id).toBe("org-a");
    expect((await route.PUT(req("http://a.example.test/api/credit-notes?credit_note_id=credit-a", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ credit_note_number: "CN-A-EDIT", credit_note_date: "2026-01-01", credit_note_type: "Adjustment", reason: "Same tenant synthetic edit", gross_amount: 11 }) }))).status).toBe(200);
    expect((await route.PATCH(req("http://a.example.test/api/credit-notes?credit_note_id=credit-a", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "approved" }) }))).status).toBe(200);
    expect((await route.DELETE(req("http://a.example.test/api/credit-notes?credit_note_id=credit-a", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "Same tenant synthetic delete" }) }))).status).toBe(200);
    expect(state.writes.filter((write) => write.table === "credit_notes").every((write) => write.payload?.organization_id === undefined || write.payload.organization_id === "org-a")).toBe(true);
  });

  it("blocks retry filing before status writes when the tenant-owned destination is missing", async () => {
    const route = await import("../../app/api/credit-notes/route.ts");
    rows.credit_notes[0].approval_status = "Approved";
    rows.credit_notes[0].status = "Approved";
    rows.work_order_drive_folders = [];
    const response = await route.PATCH(req("http://a.example.test/api/credit-notes?credit_note_id=credit-a", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "retry_filing" }) }));
    expect(response.status).toBe(503);
    expect(state.writes).toEqual([]);
  });

  it("rejects unknown-host and denied Credit Note mutations before side effects", async () => {
    const route = await import("../../app/api/credit-notes/route.ts");
    state.host = "unknown.example.test";
    const unknownHost = await route.PUT(req("http://unknown.example.test/api/credit-notes?credit_note_id=credit-a", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ credit_note_number: "CN-A-EDIT", credit_note_date: "2026-01-01", credit_note_type: "Adjustment", reason: "Unknown host attempt", gross_amount: 11 }) }));
    expect(unknownHost.status).toBe(403);
    expect(state.writes).toEqual([]);
    state.host = "a.example.test";
    state.denied = true;
    const denied = await route.POST(new Request("http://a.example.test/api/credit-notes", { method: "POST", headers: { host: "a.example.test", authorization: "Bearer synthetic" }, body: new FormData() }));
    expect(denied.status).toBe(403);
    expect(state.writes).toEqual([]);
  });
});
