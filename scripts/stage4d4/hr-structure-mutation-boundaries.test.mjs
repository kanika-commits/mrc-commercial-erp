import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", deny: false, writes: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", is_primary: true, slug: "a" }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  organization_modules: [], user_roles: [], roles: [], user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [], sites: [],
  hr_departments: [{ id: "department-a", organization_id: "org-a", department_name: "A Department", status: "active" }, { id: "department-b", organization_id: "org-b", department_name: "B Secret Department", status: "active" }],
  hr_designations: [{ id: "designation-a", organization_id: "org-a", department_id: null, designation_name: "A Designation", status: "active" }, { id: "designation-b", organization_id: "org-b", department_id: null, designation_name: "B Secret Designation", status: "active" }],
  hr_employees: [],
};
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let result = clone(rows[table] || []); let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => row[key] === value); return q; },
    in(key, values) { result = result.filter((row) => values.includes(row[key])); return q; },
    neq(key, value) { result = result.filter((row) => row[key] !== value); return q; },
    ilike() { return q; },
    limit() { return q; }, order() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    update(payload) { mutation = { table, op: "update", payload, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}
const db = { from: query };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"] })) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) } : ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => undefined) }));

const req = (url, init = {}) => new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } });
const params = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.deny = false; state.writes = []; });

describe("HR department and designation mutation tenant boundaries", () => {
  it("updates and soft-deletes same-tenant department and designation records", async () => {
    const departments = await import("../../app/api/hr/departments/[id]/route.ts");
    const designations = await import("../../app/api/hr/designations/[id]/route.ts");
    expect((await departments.PUT(req("http://a.example.test/hr/departments/department-a", { method: "PUT", body: JSON.stringify({ department_name: "A Updated" }) }), params("department-a"))).status).toBe(200);
    expect((await departments.DELETE(req("http://a.example.test/hr/departments/department-a", { method: "DELETE" }), params("department-a"))).status).toBe(200);
    expect((await designations.PUT(req("http://a.example.test/hr/designations/designation-a", { method: "PUT", body: JSON.stringify({ designation_name: "A Updated Designation" }) }), params("designation-a"))).status).toBe(200);
    expect((await designations.DELETE(req("http://a.example.test/hr/designations/designation-a", { method: "DELETE" }), params("designation-a"))).status).toBe(200);
    expect(state.writes).toHaveLength(4);
    expect(state.writes.every((write) => write.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
  });

  it("rejects foreign targets, unknown host, and denied mutations before writes", async () => {
    const departments = await import("../../app/api/hr/departments/[id]/route.ts");
    const designations = await import("../../app/api/hr/designations/[id]/route.ts");
    expect((await departments.PUT(req("http://a.example.test/hr/departments/department-b", { method: "PUT", body: JSON.stringify({ department_name: "Foreign" }) }), params("department-b"))).status).toBe(403);
    expect((await designations.DELETE(req("http://a.example.test/hr/designations/designation-b", { method: "DELETE" }), params("designation-b"))).status).toBe(403);
    state.host = "unknown.example.test";
    expect((await departments.DELETE(req("http://unknown.example.test/hr/departments/department-a", { method: "DELETE" }), params("department-a"))).status).toBe(403);
    state.host = "a.example.test"; state.deny = true;
    expect((await designations.PUT(req("http://a.example.test/hr/designations/designation-a", { method: "PUT", body: JSON.stringify({ designation_name: "Denied" }) }), params("designation-a"))).status).toBe(403);
    expect(state.writes).toEqual([]);
  });
});
