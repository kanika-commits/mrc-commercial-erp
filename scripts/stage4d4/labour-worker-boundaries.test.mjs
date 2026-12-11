import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", userId: "user-a", deny: false, writes: [], storage: [], signed: [], rpcs: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "labour_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [], hr_employees: [], labour_site_configurations: [], labour_organization_configurations: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site", status: "active" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "A Vendor", status: "active" }, { id: "vendor-b", organization_id: "org-b", vendor_name: "B Vendor", status: "active" }],
  labour_contractor_profiles: [{ id: "contractor-a", organization_id: "org-a", vendor_id: "vendor-a", contractor_code: "A-CTR", contractor_status: "active", vendors: { vendor_name: "A Vendor" } }],
  labour_trades: [{ id: "trade-a", organization_id: "org-a", trade_name: "A Trade", trade_code: "AT", status: "active" }, { id: "trade-b", organization_id: "org-b", trade_name: "B Trade", status: "active" }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "A/WO/1", wo_type: "Daily Wage", status: "active", approval_status: "approved" }],
  manpower_work_orders: [],
  labour_workers: [
    { id: "worker-a", organization_id: "org-a", labour_code: "A-001", worker_name: "A Worker", worker_type: "contractor_labour", status: "active", current_contractor_profile_id: "contractor-a", current_company_id: "company-a", current_site_id: "site-a", current_work_order_id: "wo-a", labour_trade_id: "trade-a", skill_level: "skilled" },
    { id: "worker-b", organization_id: "org-b", labour_code: "B-001", worker_name: "B Worker", status: "active", current_contractor_profile_id: "contractor-b", current_company_id: "company-b", current_site_id: "site-b" },
  ],
  labour_deployments: [{ id: "deployment-a", organization_id: "org-a", labour_worker_id: "worker-a", contractor_profile_id: "contractor-a", company_id: "company-a", site_id: "site-a", work_order_id: "wo-a", labour_trade_id: "trade-a", skill_level: "skilled", status: "active", effective_to: null, commercial_model: "daily_wage" }],
  labour_documents: [{ id: "document-a", organization_id: "org-a", labour_worker_id: "worker-a", document_type: "PAN", document_name: "A PAN", storage_provider: "supabase", storage_bucket: "labour-documents", storage_key: "org-a/worker-a/PAN/a.pdf", version: 1, is_active: true }],
  labour_wage_rates: [{ id: "rate-a", organization_id: "org-a", labour_worker_id: "worker-a", base_rate: 1000, effective_from: "2026-01-01", effective_to: null, status: "active", trade_id: "trade-a", wage_type: "daily" }],
  labour_site_ins: [], labour_site_in_engineer_assignments: [], labour_advances: [], erp_audit_logs: [{ id: "audit-a", organization_id: "org-a", entity_type: "labour_worker", record_id: "worker-a", action: "create", description: "A worker activity" }],
};
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || [])); let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { if (mutation) mutation.filters.push({ key, values }); result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    is(key, value) { result = result.filter((row) => valueAt(row, key) === value); return q; },
    not() { return q; }, or() { return q; }, lte() { return q; }, gte() { return q; }, order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-created`, organization_id: "org-a" }, error: null }); },
    insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  }; return q;
}
const db = {
  from: query,
  rpc: async (name, args) => { state.rpcs.push({ name, args }); return { data: { closed_deployments: 1 }, error: null }; },
  storage: { from: (bucket) => ({ upload: async (key) => { state.storage.push({ op: "upload", bucket, key }); return { error: null }; }, remove: async (keys) => { state.storage.push({ op: "remove", bucket, keys }); return { error: null }; }, createSignedUrl: async (key) => { state.signed.push({ bucket, key }); return { data: { signedUrl: `signed://${bucket}/${key}` }, error: null }; } }) },
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon"; process.env.PRIVATE_STORAGE_PROVIDER = "supabase";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: state.userId, email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["labour_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.userId = "user-a"; state.deny = false; state.writes = []; state.storage = []; state.signed = []; state.rpcs = []; });

describe("Stage 4G-7C Labour worker boundaries", () => {
  it("lists and reads only Organization A workers and activity", async () => {
    const collection = await import("../../app/api/labour/workers/route.ts"); const detail = await import("../../app/api/labour/workers/[id]/route.ts");
    const list = await collection.GET(req("http://a.example.test/api/labour/workers")); const one = await detail.GET(req("http://a.example.test/api/labour/workers/worker-a"), ctx("worker-a"));
    expect(list.status).toBe(200); expect(one.status).toBe(200); const listBody = await list.json(); const body = await one.json();
    expect(JSON.stringify(listBody)).toContain("A Worker"); expect(JSON.stringify(listBody)).not.toContain("B Worker"); expect(JSON.stringify(body)).toContain("A worker activity");
  });
  it("creates and updates a same-tenant worker with organization-scoped writes", async () => {
    const collection = await import("../../app/api/labour/workers/route.ts"); const detail = await import("../../app/api/labour/workers/[id]/route.ts");
    const created = await collection.POST(json("http://a.example.test", { labour_code: "A-NEW", worker_name: "New A Worker", current_contractor_profile_id: "contractor-a", labour_trade_id: "trade-a", status: "active" }));
    expect(created.status).toBe(200);
    const updated = await detail.PUT(json("http://a.example.test", { worker_name: "A Worker Updated", current_contractor_profile_id: "contractor-a", labour_trade_id: "trade-a", current_work_order_id: "wo-a" }, "PUT"), ctx("worker-a"));
    expect(updated.status).toBe(200);
    expect(state.writes.some((write) => write.payload?.organization_id === "org-a")).toBe(true);
    expect(state.writes.filter((write) => write.table === "labour_workers" && write.op === "update").every((write) => write.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
  });
  it("scopes worker documents and wage-rate reads/writes to the parent worker", async () => {
    const documents = await import("../../app/api/labour/workers/[id]/documents/route.ts"); const wages = await import("../../app/api/labour/workers/[id]/wage-rates/route.ts");
    const read = await documents.GET(req("http://a.example.test/api/labour/workers/worker-a?document_id=document-a"), ctx("worker-a")); expect(read.status).toBe(200); expect(state.signed[0]).toEqual({ bucket: "labour-documents", key: "org-a/worker-a/PAN/a.pdf" });
    const form = new FormData(); form.set("file", new File(["synthetic"], "a.pdf", { type: "application/pdf" })); form.set("document_type", "PAN");
    expect((await documents.POST(req("http://a.example.test", { method: "POST", body: form }), ctx("worker-a"))).status).toBe(200);
    expect(state.storage.some((entry) => entry.op === "upload" && entry.key.startsWith("org-a/worker-a/"))).toBe(true);
    expect((await wages.GET(req("http://a.example.test"), ctx("worker-a"))).status).toBe(200);
    expect((await wages.POST(json("http://a.example.test", { wage_type: "daily", effective_from: "2027-01-01", base_rate: "1200", reason: "Annual rate revision for A worker", trade_id: "trade-a", work_order_id: "wo-a" }), ctx("worker-a"))).status).toBe(200);
    expect(state.writes.some((write) => write.table === "labour_wage_rates" && write.payload?.organization_id === "org-a")).toBe(true);
  });
  it("rejects foreign workers/children and fail-closed contexts before side effects", async () => {
    const detail = await import("../../app/api/labour/workers/[id]/route.ts"); const documents = await import("../../app/api/labour/workers/[id]/documents/route.ts"); const wages = await import("../../app/api/labour/workers/[id]/wage-rates/route.ts");
    expect((await detail.GET(req("http://a.example.test"), ctx("worker-b"))).status).toBe(404); expect((await documents.GET(req("http://a.example.test?document_id=document-a"), ctx("worker-b"))).status).toBe(404); expect((await wages.POST(json("http://a.example.test", { wage_type: "daily", effective_from: "2027-01-01", base_rate: "1200", reason: "Foreign worker attempt", trade_id: "trade-b" }), ctx("worker-b"))).status).toBe(404);
    state.host = "unknown.example.test"; expect((await detail.DELETE(req("http://unknown.example.test", { method: "DELETE" }), ctx("worker-a"))).status).toBe(403);
    state.host = "a.example.test"; state.userId = "user-b"; expect((await detail.GET(req("http://a.example.test"), ctx("worker-a"))).status).toBe(403);
    state.userId = "user-a"; state.deny = true; expect((await detail.PUT(json("http://a.example.test", { worker_name: "Denied", current_contractor_profile_id: "contractor-a", labour_trade_id: "trade-a" }, "PUT"), ctx("worker-a"))).status).toBe(403);
    expect(state.storage).toEqual([]); expect(state.writes).toEqual([]); expect(state.rpcs).toEqual([]);
  });
});
