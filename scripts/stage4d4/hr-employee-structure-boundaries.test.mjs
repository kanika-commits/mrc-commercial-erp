import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", deny: false, writes: [], rpcs: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "B Company", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: "company-b", site_name: "B Site", status: "active" }],
  hr_departments: [{ id: "department-a", organization_id: "org-a", department_name: "A Department", department_code: "AD", status: "active" }, { id: "department-b", organization_id: "org-b", department_name: "B Department", department_code: "BD", status: "active" }],
  hr_designations: [{ id: "designation-a", organization_id: "org-a", department_id: "department-a", designation_name: "A Designation", designation_code: "ADES", status: "active" }, { id: "designation-b", organization_id: "org-b", department_id: "department-b", designation_name: "B Designation", designation_code: "BDES", status: "active" }],
  hr_employees: [{ id: "employee-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_code: "A-001", employee_name: "A Employee", department_id: "department-a", designation_id: "designation-a", status: "active" }, { id: "employee-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", employee_code: "B-001", employee_name: "B Employee", department_id: "department-b", designation_id: "designation-b", status: "active" }],
};

function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || [])); let mutation = null;
  const q = {
    select() { return q; }, eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; }, in(key, values) { if (mutation) mutation.filters.push({ key, values }); result = result.filter((row) => values.includes(valueAt(row, key))); return q; }, neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; }, ilike(key, value) { const needle = String(value).replace(/^%|%$/g, "").toLowerCase(); result = result.filter((row) => String(valueAt(row, key) || "").toLowerCase().includes(needle)); return q; }, or() { return q; }, order() { return q; }, range() { return q; }, limit() { return q; }, maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); }, single() { return Promise.resolve({ data: result[0] || { id: `${table}-new`, organization_id: "org-a" }, error: null }); }, insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); result = Array.isArray(payload) ? payload : [{ ...payload, id: `${table}-new` }]; return q; }, update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; }, delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; }, then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  }; return q;
}
const db = { from: query, rpc: async (name, args) => { state.rpcs.push({ name, args }); return { data: "EMP-NEW", error: null }; }, storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "signed://synthetic" }, error: null }) }) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny || state.host !== "a.example.test" || rows.organization_memberships[0].membership_status !== "active" ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }], tenantContext: { scope: "organization", organizationId: "org-a", enabledModules: ["hr_employees"] } }) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => undefined) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
beforeEach(() => { state.host = "a.example.test"; state.deny = false; state.writes = []; state.rpcs = []; rows.organization_memberships[0].membership_status = "active"; });

describe("Stage 4H-1 HR employee and structure boundaries", () => {
  it("lists only the hostname tenant and its department/designation lookups", async () => {
    const employees = await import("../../app/api/hr/employees/route.ts"); const departments = await import("../../app/api/hr/departments/route.ts"); const designations = await import("../../app/api/hr/designations/route.ts");
    const employeeResponse = await employees.GET(req("http://a.example.test/api/hr/employees?organization_id=org-b&lookup=1"));
    const employeeBody = await employeeResponse.json(); expect(employeeResponse.status).toBe(200); expect(employeeBody.employees.map((row) => row.id)).toEqual(["employee-a"]);
    const departmentBody = await (await departments.GET(req("http://a.example.test/api/hr/departments?purpose=employee_lookup"))).json(); expect(departmentBody.departments.map((row) => row.id)).toEqual(["department-a"]);
    const designationBody = await (await designations.GET(req("http://a.example.test/api/hr/designations?purpose=employee_lookup"))).json(); expect(designationBody.designations.map((row) => row.id)).toEqual(["designation-a"]);
  });
  it("creates an Organization A employee with an organization-level site whose legacy company differs", async () => {
    const employees = await import("../../app/api/hr/employees/route.ts");
    const response = await employees.POST(json("http://a.example.test", { organization_id: "org-b", company_id: "company-a", site_id: "site-a", department_id: "department-a", designation_id: "designation-a", employee_name: "New A Employee", date_of_joining: "2025-01-01" }));
    expect(response.status).toBe(200); expect(state.rpcs).toEqual([{ name: "next_employee_code_for_organization", args: { p_organization_id: "org-a" } }]);
    const write = state.writes.find((item) => item.table === "hr_employees"); expect(write.payload.organization_id).toBe("org-a"); expect(write.payload.company_id).toBe("company-a"); expect(write.payload.site_id).toBe("site-a");
  });
  it("rejects foreign company/parent references, unknown host, and inactive membership before writes", async () => {
    const employees = await import("../../app/api/hr/employees/route.ts");
    expect((await employees.POST(json("http://a.example.test", { company_id: "company-b", site_id: "site-a", department_id: "department-a", designation_id: "designation-a", employee_name: "Rejected", date_of_joining: "2025-01-01" }))).status).toBe(403); expect(state.writes).toEqual([]);
    state.host = "unknown.example.test"; expect((await employees.GET(req("http://unknown.example.test/api/hr/employees?lookup=1"))).status).toBe(403); expect(state.writes).toEqual([]);
    state.host = "a.example.test"; rows.organization_memberships[0].membership_status = "inactive"; expect((await employees.GET(req("http://a.example.test/api/hr/employees?lookup=1"))).status).toBe(403); expect(state.writes).toEqual([]);
    rows.organization_memberships[0].membership_status = "active"; state.deny = true; expect((await employees.GET(req("http://a.example.test/api/hr/employees?lookup=1"))).status).toBe(403); expect(state.writes).toEqual([]);
  });
});
