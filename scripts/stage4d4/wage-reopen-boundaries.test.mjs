import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { writes: [], host: "a.example.test" };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active" }],
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", status: "active" }],
  labour_wage_periods: [{ id: "wage-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", status: "draft", summary: {} }],
  labour_advance_recoveries: [{ id: "recovery-a", wage_period_id: "wage-a", organization_id: "org-a", advance_id: "advance-a", amount: 10 }],
  labour_advances: [{ id: "advance-a", organization_id: "org-a", amount: 100, recovered_amount: 10, balance_amount: 90, status: "active" }, { id: "advance-b", organization_id: "org-b", amount: 200, recovered_amount: 20, balance_amount: 180, status: "active" }],
};
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let result = clone(rows[table] || []);
  let mutation = null;
  const q = {
    select() { return q; }, eq(key, value) { result = result.filter((row) => row[key] === value); if (mutation) mutation.filters.push({ key, value }); return q; },
    in(key, values) { result = result.filter((row) => values.includes(row[key])); return q; },
    neq(key, value) { result = result.filter((row) => row[key] !== value); return q; }, order() { return q; }, range() { return q; }, limit() { return q; },
    update(payload) { mutation = { table, op: "update", payload, filters: [] }; state.writes.push(mutation); return q; },
    delete() { mutation = { table, op: "delete", filters: [] }; state.writes.push(mutation); return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-new` }, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}
const db = { from: query };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] })) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
const request = (body) => new Request("http://a.example.test/api/labour/wages/wage-a", { method: "PATCH", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify(body) });
const context = { params: Promise.resolve({ id: "wage-a" }) };
beforeEach(() => { state.writes.length = 0; state.host = "a.example.test"; });

describe("Labour wage reopen ownership", () => {
  it("reopens an owned wage period and updates only the Organization A advance", async () => {
    const route = await import("../../app/api/labour/wages/[id]/route.ts");
    const response = await route.PATCH(request({ reason: "Correcting the approved attendance calculation." }), context);
    expect(response.status).toBe(200);
    expect(state.writes.filter((write) => write.table === "labour_advances")[0].filters).toEqual(expect.arrayContaining([{ key: "id", value: "advance-a" }, { key: "organization_id", value: "org-a" }]));
    expect(state.writes.filter((write) => write.table === "labour_wage_periods")[0].filters).toEqual(expect.arrayContaining([{ key: "id", value: "wage-a" }, { key: "organization_id", value: "org-a" }]));
  });

  it("does not mutate a foreign advance attached to an Organization A recovery row", async () => {
    rows.labour_advance_recoveries[0].advance_id = "advance-b";
    const route = await import("../../app/api/labour/wages/[id]/route.ts");
    const response = await route.PATCH(request({ reason: "Reopen without touching a foreign advance." }), context);
    expect(response.status).toBe(200);
    expect(state.writes.some((write) => write.table === "labour_advances")).toBe(false);
    rows.labour_advance_recoveries[0].advance_id = "advance-a";
  });
});
