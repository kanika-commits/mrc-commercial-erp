import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", userId: "user-a", deny: false, writes: [], storage: [], signed: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "labour_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [], hr_employees: [], labour_site_configurations: [], labour_organization_configurations: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", status: "active" }],
  vendors: [
    { id: "vendor-a", organization_id: "org-a", vendor_name: "A Vendor", status: "active" },
    { id: "vendor-new", organization_id: "org-a", vendor_name: "A New Vendor", status: "active" },
    { id: "vendor-b", organization_id: "org-b", vendor_name: "B Vendor", status: "active" },
  ],
  labour_contractor_profiles: [
    { id: "contractor-a", organization_id: "org-a", vendor_id: "vendor-a", contractor_code: "A-CTR", contractor_status: "active", vendors: { id: "vendor-a", vendor_name: "A Vendor", organization_id: "org-a" } },
    { id: "contractor-b", organization_id: "org-b", vendor_id: "vendor-b", contractor_code: "B-CTR", contractor_status: "active", vendors: { id: "vendor-b", vendor_name: "B Vendor", organization_id: "org-b" } },
  ],
  vendor_contacts: [{ id: "contact-a", vendor_id: "vendor-a", contact_name: "A Contact", is_primary: true }],
  labour_workers: [{ id: "worker-a", organization_id: "org-a", current_contractor_profile_id: "contractor-a", current_site_id: "site-a", status: "active", worker_name: "A Worker" }],
  labour_deployments: [{ id: "deployment-a", organization_id: "org-a", contractor_profile_id: "contractor-a", company_id: "company-a", site_id: "site-a", status: "active", commercial_model: "daily_wage" }],
  labour_contractor_documents: [{ id: "document-a", organization_id: "org-a", contractor_profile_id: "contractor-a", document_type: "labour_license", document_name: "A License", storage_bucket: "labour-documents", storage_key: "org-a/contractors/contractor-a/labour_license/a.pdf", version: 1, is_active: true }],
  erp_audit_logs: [{ id: "audit-a", organization_id: "org-a", module_code: "labour_contractors", entity_type: "labour_contractor_profile", record_id: "contractor-a", action: "create", description: "A activity" }],
};

function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || []));
  let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { if (mutation) mutation.filters.push({ key, values }); result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    not() { return q; }, is(key, value) { result = result.filter((row) => valueAt(row, key) === value); return q; },
    order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-created`, organization_id: "org-a" }, error: null }); },
    insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
  };
  return q;
}
const db = {
  from: query,
  storage: { from: (bucket) => ({
    upload: async (key) => { state.storage.push({ op: "upload", bucket, key }); return { error: null }; },
    remove: async (keys) => { state.storage.push({ op: "remove", bucket, keys }); return { error: null }; },
    createSignedUrl: async (key) => { state.signed.push({ bucket, key }); return { data: { signedUrl: `signed://${bucket}/${key}` }, error: null }; },
  }) },
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
process.env.PRIVATE_STORAGE_PROVIDER = "supabase";

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: state.userId, email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["labour_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));

function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.userId = "user-a"; state.deny = false; state.writes = []; state.storage = []; state.signed = []; });

describe("Stage 4G-7B Labour contractor boundaries", () => {
  it("lists and reads only the tenant-owned contractor and activity", async () => {
    const collection = await import("../../app/api/labour/contractors/route.ts");
    const detail = await import("../../app/api/labour/contractors/[id]/route.ts");
    const list = await collection.GET(req("http://a.example.test/api/labour/contractors"));
    const one = await detail.GET(req("http://a.example.test/api/labour/contractors/contractor-a"), ctx("contractor-a"));
    expect(list.status).toBe(200);
    expect(one.status).toBe(200);
    const listBody = await list.json();
    const body = await one.json();
    expect(JSON.stringify(listBody)).toContain("A Vendor");
    expect(JSON.stringify(listBody)).not.toContain("B Vendor");
    expect(JSON.stringify(body)).toContain("A activity");
    expect(JSON.stringify(body)).not.toContain("B Vendor");
  });

  it("creates, updates, and deactivates only within the trusted organization", async () => {
    const collection = await import("../../app/api/labour/contractors/route.ts");
    const detail = await import("../../app/api/labour/contractors/[id]/route.ts");
    expect((await collection.POST(json("http://a.example.test", { vendor_id: "vendor-new", contractor_code: "A-NEW" }))).status).toBe(200);
    expect((await detail.PUT(json("http://a.example.test", { contractor_code: "A-UPDATED" }, "PUT"), ctx("contractor-a"))).status).toBe(200);
    expect((await detail.DELETE(req("http://a.example.test", { method: "DELETE" }), ctx("contractor-a"))).status).toBe(200);
    const writes = state.writes.filter((write) => write.payload);
    expect(writes.some((write) => write.payload.organization_id === "org-a")).toBe(true);
    expect(state.writes.filter((write) => write.table === "labour_contractor_profiles" && write.op === "update").every((write) => write.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
  });

  it("scopes signed URLs and document upload/delete to the owned contractor", async () => {
    const documents = await import("../../app/api/labour/contractors/[id]/documents/route.ts");
    const read = await documents.GET(req("http://a.example.test/api/labour/contractors/contractor-a?document_id=document-a"), ctx("contractor-a"));
    expect(read.status).toBe(200);
    expect(state.signed).toEqual([{ bucket: "labour-documents", key: "org-a/contractors/contractor-a/labour_license/a.pdf" }]);
    const form = new FormData();
    form.set("file", new File(["synthetic"], "a.pdf", { type: "application/pdf" }));
    form.set("document_type", "Labour Licence");
    expect((await documents.POST(req("http://a.example.test", { method: "POST", body: form }), ctx("contractor-a"))).status).toBe(200);
    expect(state.storage.some((entry) => entry.op === "upload" && entry.key.startsWith("org-a/contractors/contractor-a/"))).toBe(true);
    expect((await documents.DELETE(req("http://a.example.test/api/labour/contractors/contractor-a/documents?document_id=document-a", { method: "DELETE" }), ctx("contractor-a"))).status).toBe(200);
    expect(state.storage.some((entry) => entry.op === "remove" && entry.keys[0].startsWith("org-a/contractors/contractor-a/"))).toBe(true);
  });

  it("rejects foreign IDs, unknown hosts, missing membership, and permissions before side effects", async () => {
    const detail = await import("../../app/api/labour/contractors/[id]/route.ts");
    const documents = await import("../../app/api/labour/contractors/[id]/documents/route.ts");
    expect((await detail.GET(req("http://a.example.test/api/labour/contractors/contractor-b"), ctx("contractor-b"))).status).toBe(404);
    expect((await documents.GET(req("http://a.example.test/api/labour/contractors/contractor-b?document_id=document-a"), ctx("contractor-b"))).status).toBe(404);
    state.host = "unknown.example.test";
    expect((await detail.DELETE(req("http://unknown.example.test", { method: "DELETE" }), ctx("contractor-a"))).status).toBe(403);
    state.host = "a.example.test"; state.userId = "user-b";
    expect((await detail.GET(req("http://a.example.test", {}), ctx("contractor-a"))).status).toBe(403);
    state.userId = "user-a"; state.deny = true;
    expect((await detail.PUT(json("http://a.example.test", { contractor_code: "DENIED" }, "PUT"), ctx("contractor-a"))).status).toBe(403);
    expect(state.storage).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it("returns only organization-owned vendor options", async () => {
    const options = await import("../../app/api/labour/contractors/vendor-options/route.ts");
    const response = await options.GET(req("http://a.example.test/api/labour/contractors/vendor-options"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(JSON.stringify(body)).not.toContain("B Vendor");
  });
});
