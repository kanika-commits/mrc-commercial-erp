import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", deny: false, writes: [], audit: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active" }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }, { id: "company-b", organization_id: "org-b", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: "company-b", status: "active" }],
  hr_departments: [{ id: "dept-a", organization_id: "org-a" }, { id: "dept-b", organization_id: "org-b" }],
  hr_designations: [{ id: "desig-a", organization_id: "org-a" }, { id: "desig-b", organization_id: "org-b" }],
  hr_employees: [
    { id: "employee-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_code: "A-001", employee_name: "A Employee", user_id: "user-a", status: "active", date_of_joining: "2025-01-01", department_id: "dept-a", designation_id: "desig-a" },
    { id: "employee-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", employee_code: "B-001", employee_name: "B Employee", user_id: null, status: "active", date_of_joining: "2025-01-01" },
  ],
  employee_compliance_records: [
    { id: "compliance-a", organization_id: "org-a", employee_id: "employee-a", record_type: "license", status: "active" },
    { id: "compliance-cross", organization_id: "org-b", employee_id: "employee-a", record_type: "foreign", status: "active" },
    { id: "compliance-b", organization_id: "org-b", employee_id: "employee-b", record_type: "license", status: "active" },
  ],
  erp_audit_logs: [
    { id: "audit-a", organization_id: "org-a", record_id: "employee-a", action: "update", description: "A audit" },
    { id: "audit-cross", organization_id: "org-b", record_id: "employee-a", action: "foreign", description: "B audit for A id" },
    { id: "audit-b", organization_id: "org-b", record_id: "employee-b", action: "update", description: "B audit" },
  ],
  employee_employment_history: [
    { id: "history-a", organization_id: "org-a", employee_id: "employee-a", event_type: "joining", event_date: "2025-01-01", title: "Joined" },
    { id: "history-cross", organization_id: "org-b", employee_id: "employee-a", event_type: "foreign", event_date: "2025-01-02", title: "Foreign" },
  ],
  employee_salary_history: [
    { id: "salary-a", organization_id: "org-a", employee_id: "employee-a", revision_no: 1, revision_type: "initial", effective_from: "2025-01-01", effective_to: null, status: "current", basic_salary: 1000 },
    { id: "salary-cross", organization_id: "org-b", employee_id: "employee-a", revision_no: 9, revision_type: "foreign", effective_from: "2025-01-02", effective_to: null, status: "current", basic_salary: 9999 },
    { id: "salary-b", organization_id: "org-b", employee_id: "employee-b", revision_no: 1, revision_type: "initial", effective_from: "2025-01-01", effective_to: null, status: "current", basic_salary: 9000 },
  ],
  reimbursement_claims: [],
};

function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function clone(value) { return JSON.parse(JSON.stringify(value)); }

function query(table) {
  let result = clone(rows[table] || []);
  let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { result = result.filter((row) => valueAt(row, key) === value); if (mutation) mutation.filters.push({ key, value }); return q; },
    neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); if (mutation) mutation.filters.push({ key, value, neq: true }); return q; },
    in(key, values) { result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    or() { return q; },
    gte(key, value) { result = result.filter((row) => String(valueAt(row, key) || "") >= value); return q; },
    lte(key, value) { result = result.filter((row) => String(valueAt(row, key) || "") <= value); return q; },
    order() { return q; }, limit() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-new`, organization_id: "org-a" }, error: null }); },
    insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); result = [{ ...(Array.isArray(payload) ? payload[0] : payload), id: `${table}-new` }]; return q; },
    update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}

const db = {
  from: query,
  rpc: async (name, args) => { state.writes.push({ op: "rpc", name, args }); return { data: null, error: null }; },
};

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  requirePermission: vi.fn(async () => (state.deny || state.host !== "a.example.test" || rows.organization_memberships[0].membership_status !== "active")
    ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) }
    : { user: { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }], tenantContext: { scope: "organization", organizationId: "org-a", enabledModules: ["hr_employees", "hr_salary", "hr_audit"] } }),
}));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async (_admin, _user, payload) => { state.audit.push(payload); }) }));

function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function ctx(id, extra = {}) { return { params: Promise.resolve({ id, ...extra }) }; }

beforeEach(() => {
  state.host = "a.example.test";
  state.deny = false;
  state.writes = [];
  state.audit = [];
  rows.organization_memberships[0].membership_status = "active";
});

describe("Stage 4H-3 HR employee lifecycle, compliance, audit, and history", () => {
  it("reads only Organization A compliance, audit, employment, and salary history", async () => {
    const compliance = await import("../../app/api/hr/employees/[id]/compliance/route.ts");
    const audit = await import("../../app/api/hr/employees/[id]/audit/route.ts");
    const employment = await import("../../app/api/hr/employees/[id]/employment-history/route.ts");
    const salary = await import("../../app/api/hr/employees/[id]/salary-history/route.ts");
    expect((await compliance.GET(req("http://a.example.test"), ctx("employee-a"))).status).toBe(200);
    expect((await audit.GET(req("http://a.example.test"), ctx("employee-a"))).status).toBe(200);
    expect((await employment.GET(req("http://a.example.test"), ctx("employee-a"))).status).toBe(200);
    expect((await salary.GET(req("http://a.example.test"), ctx("employee-a"))).status).toBe(200);
    for (const response of [
      await compliance.GET(req("http://a.example.test"), ctx("employee-a")),
      await audit.GET(req("http://a.example.test"), ctx("employee-a")),
      await employment.GET(req("http://a.example.test"), ctx("employee-a")),
      await salary.GET(req("http://a.example.test"), ctx("employee-a")),
    ]) expect(JSON.stringify(await response.json())).not.toContain("org-b");
    expect((await compliance.GET(req("http://a.example.test"), ctx("employee-b"))).status).toBe(404);
    expect((await audit.GET(req("http://a.example.test"), ctx("employee-b"))).status).toBe(404);
    state.host = "unknown.example.test";
    expect((await salary.GET(req("http://unknown.example.test"), ctx("employee-a"))).status).toBe(403);
  });

  it("updates and deletes an owned employee, and keeps foreign lifecycle records unreachable", async () => {
    const employee = await import("../../app/api/hr/employees/[id]/route.ts");
    const payload = { company_id: "company-a", site_id: "site-a", employee_name: "A Updated", department_id: "dept-a", designation_id: "desig-a", date_of_joining: "2025-01-01", status: "active" };
    const update = await employee.PUT(req("http://a.example.test", { method: "PUT", body: JSON.stringify(payload), headers: { "content-type": "application/json" } }), ctx("employee-a"));
    expect(update.status).toBe(200);
    expect(state.writes.find((write) => write.table === "hr_employees" && write.op === "update").payload.organization_id).toBe("org-a");
    const deletion = await employee.DELETE(req("http://a.example.test", { method: "DELETE" }), ctx("employee-a"));
    expect(deletion.status).toBe(200);
    expect(state.writes.some((write) => write.table === "hr_employees" && write.payload?.status === "deleted")).toBe(true);
    expect((await employee.DELETE(req("http://a.example.test", { method: "DELETE" }), ctx("employee-b"))).status).toBe(404);
  });

  it("creates employment and salary history only for the verified employee organization", async () => {
    const employment = await import("../../app/api/hr/employees/[id]/employment-history/route.ts");
    const salary = await import("../../app/api/hr/employees/[id]/salary-history/route.ts");
    const salaryDetail = await import("../../app/api/hr/employees/[id]/salary-history/[salaryId]/route.ts");
    const history = await employment.POST(req("http://a.example.test", { method: "POST", body: JSON.stringify({ event_type: "promoted", event_date: "2026-01-01", company_id: "company-a", site_id: "site-a", department_id: "dept-a", designation_id: "desig-a" }), headers: { "content-type": "application/json" } }), ctx("employee-a"));
    expect(history.status).toBe(200);
    const revision = await salary.POST(req("http://a.example.test", { method: "POST", body: JSON.stringify({ revision_type: "annual_increment", effective_from: "2026-02-01", basic_salary: 1200 }), headers: { "content-type": "application/json" } }), ctx("employee-a"));
    expect(revision.status).toBe(200);
    expect(state.writes.filter((write) => write.op === "insert" && ["employee_employment_history", "employee_salary_history"].includes(write.table)).every((write) => write.payload.organization_id === "org-a")).toBe(true);
    expect((await employment.POST(req("http://a.example.test", { method: "POST", body: JSON.stringify({ event_type: "promoted", event_date: "2026-01-01", company_id: "company-b", site_id: "site-b" }), headers: { "content-type": "application/json" } }), ctx("employee-a"))).status).toBe(403);
    expect((await salaryDetail.PUT(req("http://a.example.test", { method: "PUT", body: JSON.stringify({ revision_type: "annual_increment", effective_from: "2025-06-01", basic_salary: 1100 }), headers: { "content-type": "application/json" } }), ctx("employee-a", { salaryId: "salary-b" }))).status).toBe(404);
  });

  it("updates and deletes only an owned salary revision and fails closed for unknown or denied context", async () => {
    const salaryDetail = await import("../../app/api/hr/employees/[id]/salary-history/[salaryId]/route.ts");
    const update = await salaryDetail.PUT(req("http://a.example.test", { method: "PUT", body: JSON.stringify({ revision_type: "annual_increment", effective_from: "2025-06-01", basic_salary: 1100 }), headers: { "content-type": "application/json" } }), ctx("employee-a", { salaryId: "salary-a" }));
    expect(update.status).toBe(200);
    state.host = "unknown.example.test";
    expect((await salaryDetail.DELETE(req("http://unknown.example.test", { method: "DELETE" }), ctx("employee-a", { salaryId: "salary-a" }))).status).toBe(403);
    state.host = "a.example.test";
    state.deny = true;
    expect((await salaryDetail.PUT(req("http://a.example.test", { method: "PUT", body: "{}", headers: { "content-type": "application/json" } }), ctx("employee-a", { salaryId: "salary-a" }))).status).toBe(403);
    state.deny = false;
    rows.organization_memberships[0].membership_status = "inactive";
    expect((await salaryDetail.DELETE(req("http://a.example.test", { method: "DELETE" }), ctx("employee-a", { salaryId: "salary-a" }))).status).toBe(403);
  });
});
