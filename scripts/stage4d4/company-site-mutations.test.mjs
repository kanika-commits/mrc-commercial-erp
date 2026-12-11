import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { writes: [] };
const tables = {
  user_roles: [{ user_id: "actor", role_id: "role" }], roles: [{ id: "role", role_code: "super_admin" }],
  role_permissions: [{ role_id: "role", module_code: "companies", action_code: "edit", allowed: true }, { role_id: "role", module_code: "companies", action_code: "delete", allowed: true }, { role_id: "role", module_code: "sites", action_code: "edit", allowed: true }, { role_id: "role", module_code: "sites", action_code: "delete", allowed: true }], user_permissions: [],
  user_access_assignments: [{ user_id: "actor", organization_id: "org-a", company_id: null, site_id: null }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A", company_code: "A", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "B", company_code: "B", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: null, site_name: "A Site", site_code: "AS", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: "company-b", site_name: "B Site", site_code: "BS", status: "active" }],
  work_orders: [], ra_bills: [], invoices: [], payments: [], debit_notes: [], company_bank_accounts: [],
};
const copy = (x) => JSON.parse(JSON.stringify(x));
function query(table) { let data = copy(tables[table] || []); const filters = []; const q = {
  select() { return q; }, eq(k, v) { filters.push([k, v]); data = data.filter((r) => r[k] === v); return q; }, in(k, vs) { filters.push([k, vs]); data = data.filter((r) => vs.includes(r[k])); return q; }, neq() { return q; }, order() { return q; }, limit() { return q; },
  maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); }, single() { return Promise.resolve({ data: data[0] || null, error: null }); },
  then(resolve, reject) { return Promise.resolve({ data, error: null, count: data.length }).then(resolve, reject); },
  update(payload) { state.writes.push({ table, op: "update", filters, payload }); return q; }, delete() { state.writes.push({ table, op: "delete", filters }); return q; }, insert(payload) { state.writes.push({ table, op: "insert", payload }); return q; },
}; return q; }
const db = { auth: { getUser: vi.fn(async () => ({ data: { user: { id: "actor", email: "actor@test" } }, error: null })) }, from: query };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => ({ user: { id: "actor" }, roleCodes: ["super_admin"], permissions: [] })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon"; process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
const req = (method, body = {}) => new Request("http://mrc.local/api/admin", { method, headers: { authorization: "Bearer synthetic", "content-type": "application/json", host: "mrc.local" }, body: JSON.stringify(body) });
const params = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.writes = []; });

describe("Stage 4F-3 actual company/site mutations", () => {
  it("updates a same-organization company with an organization predicate", async () => {
    const route = await import("../../app/api/companies/[id]/route.ts");
    expect((await route.PUT(req("PUT", { company_name: "A2", company_code: "A2" }), params("company-a"))).status).toBe(200);
    expect(state.writes.find((w) => w.table === "companies" && w.op === "update").filters).toContainEqual(["organization_id", "org-a"]);
  });
  it("updates an organization-level site without company filtering", async () => {
    const route = await import("../../app/api/sites/[id]/route.ts");
    expect((await route.PUT(req("PUT", { site_name: "A2", site_code: "AS2" }), params("site-a"))).status).toBe(200);
    const write = state.writes.find((w) => w.table === "sites" && w.op === "update");
    expect(write.filters).toContainEqual(["organization_id", "org-a"]);
    expect(write.filters.some(([k]) => k === "company_id")).toBe(false);
  });
  it("deletes same-organization company and site with organization predicates", async () => {
    const companies = await import("../../app/api/companies/[id]/route.ts");
    const sites = await import("../../app/api/sites/[id]/route.ts");
    expect((await companies.DELETE(req("DELETE", { confirmation_text: "DELETE" }), params("company-a"))).status).toBe(200);
    expect((await sites.DELETE(req("DELETE", {}), params("site-a"))).status).toBe(200);
    expect(state.writes.filter((w) => w.op === "delete").every((w) => w.filters.some(([k, v]) => k === "organization_id" && v === "org-a"))).toBe(true);
  });
  it("rejects foreign company and site IDs before mutation", async () => {
    const companies = await import("../../app/api/companies/[id]/route.ts");
    const sites = await import("../../app/api/sites/[id]/route.ts");
    expect((await companies.PUT(req("PUT", { company_name: "X", company_code: "X" }), params("company-b"))).status).toBe(404);
    expect((await sites.PATCH(req("PATCH", { status: "inactive" }), params("site-b"))).status).toBe(404);
    expect(state.writes).toHaveLength(0);
  });
});
