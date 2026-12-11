import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", deny: false, writes: [], storageCalls: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  labour_site_configurations: [], labour_organization_configurations: [],
  hr_employees: [
    { id: "employee-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_name: "A Employee", status: "active" },
    { id: "employee-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", employee_name: "B Employee", status: "active" },
  ],
  reimbursement_claims: [
    { id: "claim-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_id: "employee-a", claim_number: "A-001", claim_date: "2026-01-01", amount: 100, gst_amount: 18, status: "draft", approval_status: "draft" },
    { id: "claim-pending-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_id: "employee-a", claim_number: "A-PENDING", claim_date: "2026-01-01", amount: 100, gst_amount: 18, total_amount: 118, status: "pending", approval_status: "pending", created_by: "user-b" },
    { id: "claim-approved-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_id: "employee-a", claim_number: "A-APPROVED", claim_date: "2026-01-01", amount: 100, gst_amount: 18, total_amount: 118, status: "approved", approval_status: "approved", created_by: "user-b" },
    { id: "claim-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", employee_id: "employee-b", claim_number: "B-001", claim_date: "2026-01-01", amount: 900, gst_amount: 162, status: "draft", approval_status: "draft", secret: "B financial value" },
  ],
  payments: [{ id: "payment-a", organization_id: "org-a" }, { id: "payment-b", organization_id: "org-b" }],
  reimbursement_status_history: [], reimbursement_documents: [
    { id: "doc-a", organization_id: "org-a", reimbursement_claim_id: "claim-a", file_name: "a.pdf", file_path: "org-a/claim-a/a.pdf", file_url: "org-a/claim-a/a.pdf", mime_type: "application/pdf" },
    { id: "doc-foreign", organization_id: "org-b", reimbursement_claim_id: "claim-a", file_name: "b.pdf", file_path: "org-b/claim-a/b.pdf", file_url: "org-b/claim-a/b.pdf", mime_type: "application/pdf" },
  ],
};

function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || []));
  const q = {
    select() { return q; },
    eq(key, value) { result = result.filter((row) => valueAt(row, key) === value); return q; },
    neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    in(key, values) { result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    ilike(key, value) { const needle = String(value).replace(/^%|%$/g, "").toLowerCase(); result = result.filter((row) => String(valueAt(row, key) || "").toLowerCase().includes(needle)); return q; },
    order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-new`, organization_id: "org-a" }, error: null }); },
    insert(payload) { state.writes.push({ table, op: "insert", payload }); result = Array.isArray(payload) ? payload : [{ ...payload, id: `${table}-new` }]; return q; },
    update(payload) { state.writes.push({ table, op: "update", payload }); return q; },
    delete() { state.writes.push({ table, op: "delete" }); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}

const db = { from: query, storage: { from: () => ({ createSignedUrl: async (path) => { state.storageCalls.push({ op: "sign", path }); return { data: { signedUrl: "signed://synthetic" }, error: null }; }, upload: async (path) => { state.storageCalls.push({ op: "upload", path }); return { data: {}, error: null }; }, remove: async (paths) => { state.storageCalls.push({ op: "remove", paths }); return { data: {}, error: null }; } }) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
beforeEach(() => { state.host = "a.example.test"; state.deny = false; state.writes = []; state.storageCalls = []; rows.organization_memberships[0].membership_status = "active"; rows.organization_memberships[0].organization_id = "org-a"; });

describe("Stage 4H-7 reimbursement tenant boundaries", () => {
  it("reads and mutates only the hostname-resolved organization", async () => {
    const collection = await import("../../app/api/hr/reimbursements/route.ts");
    const detail = await import("../../app/api/hr/reimbursements/[id]/route.ts");
    const list = await collection.GET(req("http://a.example.test/api/hr/reimbursements"));
    const listBody = await list.json();
    expect(list.status).toBe(200);
    expect(listBody.reimbursements.map((claim) => claim.id)).toEqual(["claim-a", "claim-pending-a", "claim-approved-a"]);
    expect(JSON.stringify(listBody)).not.toContain("B financial value");

    const created = await collection.POST(json("http://a.example.test/api/hr/reimbursements", { employee_id: "employee-a", claim_number: "A-002", claim_date: "2026-02-01", amount: 200, gst_amount: 36, description: "A travel" }));
    expect(created.status).toBe(200);
    const write = state.writes.find((entry) => entry.table === "reimbursement_claims" && entry.op === "insert");
    expect(write.payload.organization_id).toBe("org-a");
    expect(write.payload.employee_id).toBe("employee-a");

    expect((await detail.GET(req("http://a.example.test/api/hr/reimbursements/claim-a"), { params: Promise.resolve({ id: "claim-a" }) })).status).toBe(200);
    const documents = await import("../../app/api/hr/reimbursements/[id]/documents/route.ts");
    const documentResponse = await documents.GET(req("http://a.example.test/api/hr/reimbursements/claim-a"), { params: Promise.resolve({ id: "claim-a" }) });
    const documentBody = await documentResponse.json();
    expect(documentResponse.status).toBe(200);
    expect(documentBody.documents.map((document) => document.id)).toEqual(["doc-a"]);
    expect(state.storageCalls).toEqual([{ op: "sign", path: "org-a/claim-a/a.pdf" }]);
    const updated = await detail.PUT(json("http://a.example.test/api/hr/reimbursements/claim-a", { claim_number: "A-003", claim_date: "2026-02-02", amount: 250, gst_amount: 45 }, "PUT"), { params: Promise.resolve({ id: "claim-a" }) });
    expect(updated.status).toBe(200);
    expect(state.writes.find((entry) => entry.table === "reimbursement_claims" && entry.op === "update").payload.organization_id).toBe("org-a");
    const deleted = await detail.DELETE(json("http://a.example.test/api/hr/reimbursements/claim-a", {}, "DELETE"), { params: Promise.resolve({ id: "claim-a" }) });
    expect(deleted.status).toBe(200);
  });

  it("rejects foreign claims and invalid tenant context before writes", async () => {
    const collection = await import("../../app/api/hr/reimbursements/route.ts");
    const detail = await import("../../app/api/hr/reimbursements/[id]/route.ts");
    expect((await detail.GET(req("http://a.example.test/api/hr/reimbursements/claim-b"), { params: Promise.resolve({ id: "claim-b" }) })).status).toBe(404);
    const documents = await import("../../app/api/hr/reimbursements/[id]/documents/route.ts");
    expect((await documents.GET(req("http://a.example.test/api/hr/reimbursements/claim-b"), { params: Promise.resolve({ id: "claim-b" }) })).status).toBe(404);
    expect(state.storageCalls).toEqual([]);
    expect((await collection.POST(json("http://a.example.test/api/hr/reimbursements", { employee_id: "employee-b", claim_number: "B-002", claim_date: "2026-02-01", amount: 200, gst_amount: 0 }))).status).toBe(404);
    expect(state.writes).toEqual([]);
    state.host = "unknown.example.test";
    expect((await collection.GET(req("http://unknown.example.test/api/hr/reimbursements"))).status).toBe(403);
    expect(state.writes).toEqual([]);
    state.host = "a.example.test";
    rows.organization_memberships[0].membership_status = "inactive";
    expect((await collection.GET(req("http://a.example.test/api/hr/reimbursements"))).status).toBe(403);
    expect(state.writes).toEqual([]);
    rows.organization_memberships[0].membership_status = "active";
    state.deny = true;
    expect((await collection.POST(json("http://a.example.test/api/hr/reimbursements", { employee_id: "employee-a", claim_number: "A-004", claim_date: "2026-02-01", amount: 200, gst_amount: 0 }))).status).toBe(403);
    expect(state.writes).toEqual([]);
  });

  it("blocks approval before status or audit writes when no tenant Drive mapping exists", async () => {
    const approval = await import("../../app/api/hr/reimbursements/[id]/approve/route.ts");
    const response = await approval.POST(json("http://a.example.test/api/hr/reimbursements/claim-pending-a", {}, "POST"), { params: Promise.resolve({ id: "claim-pending-a" }) });
    expect(response.status).toBe(503);
    expect(state.writes).toEqual([]);
  });

  it("runs same-tenant submit, reject, mark-paid, history, and document mutation handlers", async () => {
    const submit = await import("../../app/api/hr/reimbursements/[id]/submit/route.ts");
    const reject = await import("../../app/api/hr/reimbursements/[id]/reject/route.ts");
    const paid = await import("../../app/api/hr/reimbursements/[id]/mark-paid/route.ts");
    const history = await import("../../app/api/hr/reimbursements/[id]/history/route.ts");
    const documents = await import("../../app/api/hr/reimbursements/[id]/documents/route.ts");
    const documentDelete = await import("../../app/api/hr/reimbursements/[id]/documents/[docId]/route.ts");
    expect((await submit.POST(json("http://a.example.test/api/hr/reimbursements/claim-a/submit", {}, "POST"), { params: Promise.resolve({ id: "claim-a" }) })).status).toBe(200);
    expect((await reject.POST(json("http://a.example.test/api/hr/reimbursements/claim-pending-a", { rejection_reason: "Insufficient supporting documentation" }), { params: Promise.resolve({ id: "claim-pending-a" }) })).status).toBe(200);
    expect((await paid.POST(json("http://a.example.test/api/hr/reimbursements/claim-approved-a", { payment_id: "payment-a" }), { params: Promise.resolve({ id: "claim-approved-a" }) })).status).toBe(200);
    expect((await paid.POST(json("http://a.example.test/api/hr/reimbursements/claim-approved-a", { payment_id: "payment-b" }), { params: Promise.resolve({ id: "claim-approved-a" }) })).status).toBe(403);
    expect((await history.GET(req("http://a.example.test/api/hr/reimbursements/claim-a/history"), { params: Promise.resolve({ id: "claim-a" }) })).status).toBe(200);

    const form = new FormData();
    form.set("document_type", "receipt");
    form.set("file", new File(["synthetic"], "receipt.pdf", { type: "application/pdf" }));
    const uploaded = await documents.POST(req("http://a.example.test/api/hr/reimbursements/claim-a/documents", { method: "POST", body: form } ), { params: Promise.resolve({ id: "claim-a" }) });
    expect(uploaded.status).toBe(200);
    expect(state.storageCalls.some((call) => call.op === "upload" && call.path.startsWith("org-a/claim-a/"))).toBe(true);
    const deleted = await documentDelete.DELETE(req("http://a.example.test/api/hr/reimbursements/claim-a/documents/doc-a", { method: "DELETE" }), { params: Promise.resolve({ id: "claim-a", docId: "doc-a" }) });
    expect(deleted.status).toBe(200);
    expect(state.storageCalls.some((call) => call.op === "remove" && call.paths[0] === "org-a/claim-a/a.pdf")).toBe(true);
  });
});
