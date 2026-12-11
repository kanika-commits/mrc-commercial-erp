import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { writes: [], host: "a.example.test", denied: false };
const rows = {
  organizations: [{ id: "org-a", status: "active" }],
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active" }],
  organization_modules: [{ organization_id: "org-a", module_code: "company_bank_accounts", enabled: true }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin" }],
  role_permissions: [
    { role_id: "role-a", module_code: "company_bank_accounts", action_code: "view", allowed: true },
    { role_id: "role-a", module_code: "company_bank_accounts", action_code: "add", allowed: true },
    { role_id: "role-a", module_code: "company_bank_accounts", action_code: "edit", allowed: true },
    { role_id: "role-a", module_code: "company_bank_accounts", action_code: "delete", allowed: true },
  ],
  user_permissions: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: null }],
  companies: [{ id: "company-a", organization_id: "org-a" }, { id: "company-b", organization_id: "org-b" }],
  company_bank_accounts: [
    { id: "account-a", organization_id: "org-a", company_id: "company-a", bank_name: "A Bank", account_number: "A-001", ifsc: "AIFC", is_default: false, status: "active" },
    { id: "account-b", organization_id: "org-b", company_id: "company-b", bank_name: "B Bank", account_number: "B-001", ifsc: "BIFC", is_default: false, status: "active" },
  ],
};
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let result = clone(rows[table] || []);
  let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => row[key] === value); return q; },
    in(key, values) { result = result.filter((row) => values.includes(row[key])); return q; },
    neq(key, value) { result = result.filter((row) => row[key] !== value); return q; },
    order() { return q; },
    update(payload) { mutation = { table, op: "update", payload, filters: [] }; state.writes.push(mutation); return q; },
    insert(payload) { mutation = { table, op: "insert", payload, filters: [] }; state.writes.push(mutation); result = [{ ...payload, id: "account-new" }]; return q; },
    maybeSingle() { if (mutation && result.length === 0) state.writes = state.writes.filter((write) => write !== mutation); return Promise.resolve({ data: result[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}
const db = { from: query, auth: { getUser: vi.fn(async () => ({ data: { user: { id: "user-a", email: "a@example.test", user_metadata: {} } }, error: null })) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverTenantContext", () => ({ resolveTenantContextForRequest: vi.fn(async (_admin, request) => request.headers.get("host") === "a.example.test" ? { organizationId: "org-a", enabledModules: ["company_bank_accounts"], isPlatformOwner: false } : null) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ user: { id: "user-a" }, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: [], enabledModules: ["company_bank_accounts"], isGlobalAccess: false })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => undefined) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(body, method = "POST") { return req("http://a.example.test/api/company-bank-accounts", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.writes = []; });

describe("Company bank account organization boundaries", () => {
  it("covers same-tenant collection/detail reads and POST/PUT/DELETE writes", async () => {
    const collection = await import("../../app/api/company-bank-accounts/route.ts");
    const detail = await import("../../app/api/company-bank-accounts/[id]/route.ts");
    expect((await collection.GET(req("http://a.example.test/api/company-bank-accounts?company_id=company-a"))).status).toBe(200);
    expect((await detail.GET(req("http://a.example.test/api/company-bank-accounts/account-a"), ctx("account-a"))).status).toBe(200);
    const created = await collection.POST(json({ company_id: "company-a", bank_name: "New A Bank", account_number: "A-002", ifsc: "A002" }));
    expect(created.status).toBe(200);
    expect(state.writes.at(-1).payload.organization_id).toBe("org-a");
    expect((await detail.PUT(json({ company_id: "company-a", bank_name: "Updated A Bank", account_number: "A-003", ifsc: "A003" }, "PUT"), ctx("account-a"))).status).toBe(200);
    expect((await detail.DELETE(req("http://a.example.test/api/company-bank-accounts/account-a", { method: "DELETE" }), ctx("account-a"))).status).toBe(200);
  });

  it("rejects foreign accounts and companies before writes", async () => {
    const collection = await import("../../app/api/company-bank-accounts/route.ts");
    const detail = await import("../../app/api/company-bank-accounts/[id]/route.ts");
    expect((await detail.GET(req("http://a.example.test/api/company-bank-accounts/account-b"), ctx("account-b"))).status).toBe(404);
    expect((await detail.DELETE(req("http://a.example.test/api/company-bank-accounts/account-b", { method: "DELETE" }), ctx("account-b"))).status).toBe(404);
    const before = state.writes.length;
    expect((await collection.POST(json({ company_id: "company-b", bank_name: "Foreign", account_number: "B-002", ifsc: "B002" }))).status).toBe(403);
    expect(state.writes.length).toBe(before);
  });

  it("fails closed before any lookup when the hostname has no tenant", async () => {
    const collection = await import("../../app/api/company-bank-accounts/route.ts");
    state.host = "unknown.example.test";
    const response = await collection.GET(req("http://unknown.example.test/api/company-bank-accounts"));
    expect(response.status).toBe(403);
    expect(state.writes).toEqual([]);
  });
});
