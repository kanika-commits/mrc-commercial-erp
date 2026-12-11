import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { writes: [], audits: [] };
const sessions = [{ id: "session-a", user_id: "user-a", session_id: "session-token-a", logout_at: null }];
const tables = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" }],
  organizations: [{ id: "org-a", name: "Organization A", status: "active" }],
  erp_module_groups: [{ id: "group-a", module_code: "reports", module_name: "Reports", route: "/reports", sort_order: 1, status: "active" }],
  erp_modules: [{ id: "module-a", module_group: "group-a", module_code: "reports", module_name: "Reports", route: "/reports", sort_order: 1, status: "active" }],
  work_orders: [
    { id: "wo-a", organization_id: "org-a", wo_number: "WO-A", wo_date: "2026-01-01", wo_type: "Civil", status: "active", wo_value: 100, gst_percent: 18, approval_status: "draft", company_id: "company-a", site_id: "site-a", created_at: "2026-01-01" },
    { id: "wo-b", organization_id: "org-b", wo_number: "WO-B", wo_date: "2026-01-01", wo_type: "Civil", status: "active", wo_value: 200, gst_percent: 18, approval_status: "draft", company_id: "company-b", site_id: "site-b", created_at: "2026-01-01" },
  ],
  organization_modules: [{ organization_id: "org-a", module_code: "reports", enabled: true }, { organization_id: "org-a", module_code: "labour", enabled: true }],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "Company A" }],
  sites: [{ id: "site-a", organization_id: "org-a", site_name: "Site A" }],
  work_order_vendors: [],
  erp_audit_logs: [{ id: "audit-a", organization_id: "org-a", module_code: "labour_workers", record_id: "worker-a", action: "create", description: "Created A", old_values: {}, new_values: {}, created_by: "user-a", created_by_name: "User A", created_at: "2026-01-01", company_id: "company-a", site_id: "site-a" }],
  labour_workers: [{ id: "worker-a", organization_id: "org-a", labour_code: "A-1", worker_name: "Worker A", current_company_id: "company-a", current_site_id: "site-a", status: "active" }],
  profiles: [{ id: "user-a", full_name: "User A", email: "a@example.test", status: "active" }],
  user_roles: [], user_permissions: [], roles: [], role_permissions: [],
};

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let rows = clone(tables[table] || []);
  const q = {
    select() { return q; },
    eq(key, value) { rows = rows.filter((row) => row[key] === value); return q; },
    neq(key, value) { rows = rows.filter((row) => row[key] !== value); return q; },
    in(key, values) { rows = rows.filter((row) => values.includes(row[key])); return q; },
    or() { return q; },
    gte() { return q; }, lte() { return q; }, lt() { return q; },
    is(key, value) { rows = rows.filter((row) => row[key] === value); return q; },
    ilike() { return q; }, filter() { return q; }, not() { return q; },
    order() { return q; }, range() { return q; }, limit() { return q; },
    insert(payload) { state.writes.push({ table, op: "insert", payload }); rows = [{ id: "session-new", ...payload }]; return q; },
    update(payload) { state.writes.push({ table, op: "update", payload }); return q; },
    maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); },
    single() { return Promise.resolve({ data: rows[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: rows, error: null, count: rows.length }).then(resolve, reject); },
  };
  return q;
}

const db = {
  from(table) { return query(table); },
  rpc(name, args) { state.writes.push({ op: "rpc", name, args }); return Promise.resolve({ data: null, error: null }); },
  auth: { getUser: vi.fn(async () => ({ data: { user: { id: "user-a", email: "a@example.test", user_metadata: {} } }, error: null })) },
};

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverAccountAccess", () => ({
  loadActiveAccountContext: vi.fn(async (_admin, user, options = {}) => ({ user, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], enabledModules: options.organizationId === "org-a" ? ["labour", "reports"] : [], isGlobalAccess: false })),
}));
vi.mock("@/lib/serverTenantContext", () => ({
  resolveTenantContext: vi.fn(async () => ({ organizationId: "org-a" })),
  resolveTenantContextForRequest: vi.fn(async (_admin, request) => request.headers.get("host") === "a.example.test" ? { organizationId: "org-a", membershipStatus: "active", isPlatformOwner: false } : null),
}));
vi.mock("@/lib/serverOrganizationScope", () => ({
  applyOrganizationScope: vi.fn((query, scope) => scope?.length === 1 ? query.eq("organization_id", scope[0]) : query),
  isInOrganizationScope: vi.fn((scope, id) => Boolean(scope?.includes(id))),
  isGlobalScope: vi.fn(() => false),
  loadActorOrganizationScope: vi.fn(async () => ["org-a"]),
}));
vi.mock("@/lib/serverPermissions", () => ({
  loadPermissionContext: vi.fn(async () => ({ user: { id: "user-a", email: "a@example.test" }, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"] })),
  hasServerPermission: vi.fn(() => true),
}));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async (_admin, _user, event) => { state.audits.push(event); }) }));
vi.mock("@/app/api/labour/_shared", () => ({
  loadCompanySiteAssignments: vi.fn(async () => ({ companyIds: ["company-a"], siteIds: ["site-a"] })),
  applyCompanySiteScope: vi.fn((query) => query),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";

function request(url, method = "GET", body) {
  return new Request(url, { method, headers: { host: "a.example.test", authorization: "Bearer synthetic", "content-type": "application/json", "user-agent": "Mozilla/5.0 Chrome/1" }, body: body === undefined ? undefined : JSON.stringify(body) });
}

beforeEach(() => { state.writes.length = 0; state.audits.length = 0; });

describe("remaining Stage 4 account, audit, and report success boundaries", () => {
  it("bootstraps only the hostname-resolved Organization A", async () => {
    const route = await import("../../app/api/admin/bootstrap/route.ts");
    const response = await route.GET(request("http://a.example.test/api/admin/bootstrap"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.access.tenantContext.organizationId).toBe("org-a");
    expect(body.access.organizations).toEqual(["org-a"]);
    expect(body.access.enabledModules).toEqual(["labour", "reports"]);
    expect(JSON.stringify(body)).not.toContain("org-b");
  });

  it("records a same-tenant client page event with Organization A", async () => {
    const route = await import("../../app/api/audit/client-event/route.ts");
    const response = await route.POST(request("http://a.example.test/api/audit/client-event", "POST", { event_type: "view_page", page_key: "reports" }));
    expect(response.status).toBe(200);
    expect(state.audits[0].organizationId).toBe("org-a");
  });

  it("rejects the client event before audit write for an unknown host", async () => {
    const route = await import("../../app/api/audit/client-event/route.ts");
    const response = await route.POST(new Request("http://unknown.example.test/api/audit/client-event", { method: "POST", headers: { host: "unknown.example.test", authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ event_type: "view_page", page_key: "reports" }) }));
    expect(response.status).toBe(403);
    expect(state.audits).toEqual([]);
  });

  it("starts and logs out only the authenticated user's session", async () => {
    const start = await import("../../app/api/auth/session/start/route.ts");
    const logout = await import("../../app/api/auth/session/logout/route.ts");
    const started = await start.POST(request("http://a.example.test/api/auth/session/start", "POST", { session_id: "new-session-token" }));
    expect(started.status).toBe(200);
    expect(state.writes[0]).toMatchObject({ table: "user_session_activity", op: "insert" });
    expect(state.writes[0].payload.organization_id).toBe("org-a");
    state.writes.length = 0;
    const closed = await logout.POST(request("http://a.example.test/api/auth/session/logout", "POST", { session_id: "session-token-a" }));
    expect(closed.status).toBe(200);
    expect(state.writes[0]).toMatchObject({ table: "user_session_activity", op: "update" });
  });

  it("rejects session start before mutation for an unknown host", async () => {
    const start = await import("../../app/api/auth/session/start/route.ts");
    const response = await start.POST(new Request("http://unknown.example.test/api/auth/session/start", { method: "POST", headers: { host: "unknown.example.test", authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ session_id: "unknown-session-token" }) }));
    expect(response.status).toBe(403);
    expect(state.writes).toEqual([]);
  });

  it("rejects session logout before mutation for an unknown host", async () => {
    const logout = await import("../../app/api/auth/session/logout/route.ts");
    const response = await logout.POST(new Request("http://unknown.example.test/api/auth/session/logout", { method: "POST", headers: { host: "unknown.example.test", authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ session_id: "unknown-session-token" }) }));
    expect(response.status).toBe(403);
    expect(state.writes).toEqual([]);
  });

  it("returns only Organization A Labour audit rows", async () => {
    const route = await import("../../app/api/reports/labour-audit/route.ts");
    const response = await route.GET(request("http://a.example.test/api/reports/labour-audit"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.rows).toHaveLength(1);
    expect(body.rows[0].labour_name).toContain("Worker A");
    expect(JSON.stringify(body)).not.toContain("Worker B");
  });

  it("loads report metadata only from Organization A work orders", async () => {
    const route = await import("../../app/api/reports/run/route.ts");
    const response = await route.GET(request("http://a.example.test/api/reports/run?dataset=work_orders"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.metadata.filter_options.company_id).toEqual([{ value: "company-a", label: "Company A" }]);
    expect(JSON.stringify(body)).not.toContain("WO-B");
  });

  it("runs a same-tenant table report without returning Organization B", async () => {
    const route = await import("../../app/api/reports/run/route.ts");
    const response = await route.POST(request("http://a.example.test/api/reports/run", "POST", {
      dataset: "work_orders",
      visualization: "table",
      fields: ["wo_number", "company", "site"],
      sort: { field: "wo_number", direction: "asc" },
    }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.result.rows).toEqual([{ wo_number: "WO-A", company: "Company A", site: "Site A" }]);
    expect(JSON.stringify(body)).not.toContain("WO-B");
  });

});
