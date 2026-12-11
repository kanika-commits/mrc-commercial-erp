import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", userId: "user-a", deny: false, writes: [], rpcs: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }], sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", status: "active" }],
  labour_trades: [], labour_workers: [{ id: "worker-a", organization_id: "org-a", labour_code: "A-001", worker_name: "A Worker", status: "active", current_contractor_profile_id: "contractor-a", current_company_id: "company-a", current_site_id: "site-a" }, { id: "worker-b", organization_id: "org-b", labour_code: "B-001", worker_name: "B Worker", status: "active", current_contractor_profile_id: null, current_company_id: "company-b", current_site_id: "site-b" }],
  labour_contractor_profiles: [], vendors: [], labour_advances: [{ id: "advance-a", organization_id: "org-a", labour_worker_id: "worker-a", company_id: "company-a", site_id: "site-a", advance_date: "2026-01-01", amount: 100, recovered_amount: 0, balance_amount: 100, recovery_mode: "manual", status: "active", purpose: "A advance" }, { id: "advance-b", organization_id: "org-b", labour_worker_id: "worker-b", company_id: "company-b", site_id: "site-b", advance_date: "2026-01-01", amount: 900, recovered_amount: 0, balance_amount: 900, recovery_mode: "manual", status: "active", purpose: "B secret" }],
};
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || [])); let mutation = null;
  const q = {
    select() { return q; }, eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { if (mutation) mutation.filters.push({ key, values }); result = result.filter((row) => values.includes(valueAt(row, key))); return q; }, neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    is(key, value) { result = result.filter((row) => valueAt(row, key) == value); return q; }, not() { return q; }, or() { return q; }, order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); }, single() { return Promise.resolve({ data: result[0] || { id: `${table}-new`, organization_id: "org-a" }, error: null }); },
    insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); return q; }, update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; }, delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  }; return q;
}
const db = { from: query, rpc: async (name, args) => { state.rpcs.push({ name, args }); return { data: null, error: null }; }, storage: { from: () => ({}) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: state.userId, email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.userId = "user-a"; state.deny = false; state.writes = []; state.rpcs = []; rows.organization_memberships[0].membership_status = "active"; });

describe("Stage 4G-7I Labour advances", () => {
  it("reads and mutates only same-tenant advances through actual handlers", async () => {
    const collection = await import("../../app/api/labour/advances/route.ts"); const detail = await import("../../app/api/labour/advances/[id]/route.ts");
    const list = await collection.GET(req("http://a.example.test/api/labour/advances")); expect(list.status).toBe(200); const body = await list.json(); expect(JSON.stringify(body)).toContain("A advance"); expect(JSON.stringify(body)).not.toContain("B secret");
    expect((await collection.POST(json("http://a.example.test", { organization_id: "org-b", labour_worker_id: "worker-a", amount: 120, advance_date: "2026-02-01", recovery_mode: "manual", purpose: "New A advance" }))).status).toBe(200);
    expect((await detail.PUT(json("http://a.example.test", { amount: 150, recovery_mode: "manual", purpose: "Updated A advance" }, "PUT"), ctx("advance-a"))).status).toBe(200);
    expect((await detail.DELETE(req("http://a.example.test", { method: "DELETE" }), ctx("advance-a"))).status).toBe(200);
    const writes = state.writes.filter((write) => write.table === "labour_advances"); expect(writes.some((write) => write.payload?.organization_id === "org-a")).toBe(true); expect(writes.filter((write) => write.op === "update").every((write) => write.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
  });
  it("rejects foreign references and fail-closed tenant or permission contexts before side effects", async () => {
    const collection = await import("../../app/api/labour/advances/route.ts"); const detail = await import("../../app/api/labour/advances/[id]/route.ts");
    expect((await detail.PUT(json("http://a.example.test", { amount: 999 }, "PUT"), ctx("advance-b"))).status).toBe(404);
    expect((await collection.POST(json("http://a.example.test", { labour_worker_id: "worker-b", amount: 120, advance_date: "2026-02-01", recovery_mode: "manual" }))).status).toBe(404);
    state.host = "unknown.example.test"; expect((await collection.GET(req("http://unknown.example.test/api/labour/advances"))).status).toBe(403);
    state.host = "a.example.test"; rows.organization_memberships[0].membership_status = "inactive"; expect((await collection.GET(req("http://a.example.test/api/labour/advances"))).status).toBe(403); rows.organization_memberships[0].membership_status = "active";
    state.deny = true; expect((await detail.DELETE(req("http://a.example.test", { method: "DELETE" }), ctx("advance-a"))).status).toBe(403);
    expect(state.writes).toEqual([]); expect(state.rpcs).toEqual([]);
  });
});
