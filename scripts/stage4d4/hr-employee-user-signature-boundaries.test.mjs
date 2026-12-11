import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", writes: [], storage: [], deny: false };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active" }],
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }],
  profiles: [{ id: "user-a", email: "a@example.test", full_name: "A User", status: "active" }, { id: "user-b", email: "b@example.test", full_name: "B User", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }, { user_id: "user-b", role_id: "role-b" }],
  roles: [{ id: "role-a", role_code: "super_admin", role_name: "Super Admin" }, { id: "role-b", role_code: "member", role_name: "Member" }],
  role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }, { user_id: "user-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b" }],
  companies: [{ id: "company-a", organization_id: "org-a" }, { id: "company-b", organization_id: "org-b" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company" }, { id: "site-b", organization_id: "org-b", company_id: "company-b" }],
  hr_employees: [{ id: "employee-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", user_id: "user-a", status: "active" }, { id: "employee-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", user_id: "user-b", status: "active" }],
  employee_signature_profiles: [{ id: "signature-a", organization_id: "org-a", employee_id: "employee-a", is_active: true, storage_bucket: "employee-signatures", storage_key: "org-a/employee-a/signature-old.png" }, { id: "signature-b", organization_id: "org-b", employee_id: "employee-b", is_active: true, storage_bucket: "employee-signatures", storage_key: "org-b/employee-b/signature.png" }],
};

function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let result = clone(rows[table] || []); let mutation = null;
  const q = {
    select() { return q; }, eq(key, value) { result = result.filter((row) => valueAt(row, key) === value); if (mutation) mutation.filters.push({ key, value }); return q; },
    neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    in(key, values) { result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    not(key, op, value) { if (op === "is" && value === null) result = result.filter((row) => valueAt(row, key) !== null && valueAt(row, key) !== undefined); return q; },
    or() { return q; }, order() { return q; }, limit() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-new` }, error: null }); },
    insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); result = [{ ...(Array.isArray(payload) ? payload[0] : payload), id: `${table}-new` }]; return q; },
    update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  }; return q;
}

const db = { from: query, rpc: async () => ({ data: null, error: null }) };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny || state.host === "unknown.example.test" ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }], tenantContext: { scope: "organization", organizationId: "org-a", enabledModules: ["hr_employees", "hr_employee_document_import"] } }) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
vi.mock("@/lib/hr/employeeSignature", () => ({ getEmployeeSignatureBlock: vi.fn(async () => null) }));
vi.mock("@/lib/storage/privateStorage", () => ({
  safeObjectKey: (parts) => parts.join("/"),
  createPrivateStorageAdapter: vi.fn(() => ({
    upload: async ({ bucket, key, file }) => { state.storage.push({ op: "upload", bucket, key }); return { provider: "synthetic", bucket, key, originalFileName: file.name, mimeType: file.type, sizeBytes: file.size }; },
    delete: async ({ bucket, key }) => { state.storage.push({ op: "delete", bucket, key }); },
  })),
}));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function ctx(id) { return { params: Promise.resolve({ id }) }; }
beforeEach(() => { state.host = "a.example.test"; state.writes = []; state.storage = []; state.deny = false; });

describe("Stage 4H-4 employee users and signatures", () => {
  it("returns only Organization A users for an Organization A employee", async () => {
    const users = await import("../../app/api/hr/employees/users/route.ts");
    const response = await users.GET(req("http://a.example.test/api/hr/employees/users?employee_id=employee-a"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.users.map((user) => user.id)).toEqual(["user-a"]);
    expect(JSON.stringify(body)).not.toContain("user-b");
    expect((await users.GET(req("http://a.example.test/api/hr/employees/users?employee_id=employee-b"))).status).toBe(404);
    state.host = "unknown.example.test";
    expect((await users.GET(req("http://unknown.example.test/api/hr/employees/users?employee_id=employee-a"))).status).toBe(403);
  });

  it("reads, uploads, replaces, and deletes only the Organization A signature", async () => {
    const signature = await import("../../app/api/hr/employees/[id]/signature/route.ts");
    expect((await signature.GET(req("http://a.example.test"), ctx("employee-a"))).status).toBe(200);
    const form = new FormData(); form.set("signature", new File(["synthetic"], "sig.png", { type: "image/png" }));
    expect((await signature.PUT(req("http://a.example.test", { method: "PUT", body: form }), ctx("employee-a"))).status).toBe(200);
    state.storage = [];
    expect((await signature.POST(req("http://a.example.test", { method: "POST", body: form }), ctx("employee-a"))).status).toBe(200);
    expect(state.storage.some((entry) => entry.op === "upload" && entry.key.startsWith("org-a/employee-a/"))).toBe(true);
    const insert = state.writes.find((write) => write.table === "employee_signature_profiles" && write.op === "update");
    expect(insert.filters).toContainEqual({ key: "organization_id", value: "org-a" });
    const before = state.storage.length;
    expect((await signature.DELETE(req("http://a.example.test", { method: "DELETE" }), ctx("employee-b"))).status).toBe(404);
    expect(state.storage.length).toBe(before);
    state.host = "unknown.example.test";
    expect((await signature.POST(req("http://unknown.example.test", { method: "POST", body: form }), ctx("employee-a"))).status).toBe(403);
  });
});
