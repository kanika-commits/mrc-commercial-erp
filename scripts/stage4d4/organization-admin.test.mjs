import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

const state = { roleCodes: ["platform_owner"], writes: [], rpcCalls: [], rpcError: null, deletedUsers: [] };
const data = {
  user_access_assignments: [{ user_id: "actor", organization_id: "org-a" }],
  organizations: [{ id: "org-a", name: "A", code: "A", status: "active" }, { id: "org-b", name: "B", code: "B", status: "active" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Co", company_code: "A", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: null, site_name: "A Site", site_code: "AS", status: "active" }],
  roles: [{ id: "role-super", role_code: "super_admin" }, { id: "role-org-new", organization_id: "org-new", role_code: "super_admin", status: "active" }], user_roles: [], profiles: [],
  vendors: [], work_orders: [], ra_bills: [], invoices: [], payments: [], debit_notes: [],
};
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function query(table) { let rows = clone(data[table] || []); const filters = []; let payload; const q = {
  select() { return q; }, eq(k, v) { filters.push([k, v]); rows = rows.filter((r) => r[k] === v); return q; }, in(k, vs) { filters.push([k, vs]); rows = rows.filter((r) => vs.includes(r[k])); return q; }, order() { return q; }, limit() { return q; },
  maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); }, single() { const result = rows[0] || (table === "organizations" ? { id: "org-new" } : table === "companies" ? { id: "company-new" } : { id: "created" }); return Promise.resolve({ data: result, error: null }); },
  then(resolve, reject) { return Promise.resolve({ data: rows, error: null, count: rows.length }).then(resolve, reject); },
  insert(value) { payload = value; state.writes.push({ table, op: "insert", payload: value }); return q; }, upsert(value) { state.writes.push({ table, op: "upsert", payload: value }); return q; }, update(value) { state.writes.push({ table, op: "update", filters, payload: value }); return q; }, delete() { state.writes.push({ table, op: "delete", filters }); return q; },
}; return q; }
const db = { from: query, rpc: vi.fn(async (name, args) => { state.rpcCalls.push({ name, args }); return state.rpcError ? { data: null, error: state.rpcError } : { data: { organization_id: "org-new", company_id: "company-new", site_id: "site-new", tenant_admin_user_id: "user-new", role_id: "role-org-new" }, error: null }; }), auth: { admin: { listUsers: vi.fn(async () => ({ data: { users: [] }, error: null })), createUser: vi.fn(async () => ({ data: { user: { id: "user-new", email: "new@example.test" } }, error: null })), deleteUser: vi.fn(async (id) => { state.deletedUsers.push(id); return { error: null }; }) } } };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  loadPermissionContext: vi.fn(async () => ({ user: { id: "actor", email: "actor@example.test" }, roleCodes: state.roleCodes, permissions: [{ module_code: "organizations", action_code: "view", allowed: true }], organizations: ["org-a"], companies: [], sites: [], enabledModules: [], isGlobalAccess: state.roleCodes.includes("platform_owner") })),
  hasServerPermission: vi.fn(() => true),
  requirePermission: vi.fn(async () => ({ user: { id: "actor", email: "actor@example.test" }, roleCodes: state.roleCodes, permissions: [{ module_code: "organizations", action_code: "add", allowed: true }, { module_code: "organizations", action_code: "edit", allowed: true }, { module_code: "organizations", action_code: "delete", allowed: true }, { module_code: "organizations", action_code: "view", allowed: true }] }))
}));
vi.mock("@/lib/serverTenantContext", () => ({ resolveTenantContextForRequest: vi.fn(async () => ({ organizationId: "org-a" })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
vi.mock("@/app/api/approvals/_shared", () => ({ loadActorAssignments: vi.fn(async () => ({ companyIds: ["company-a"], siteIds: ["site-a"] })) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
const req = (method, body = {}) => new Request("http://mrc.local/api/admin", { method, headers: { authorization: "Bearer synthetic", host: "mrc.local", ...(method === "GET" ? {} : { "content-type": "application/json" }) }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) });
const params = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.writes = []; state.rpcCalls = []; state.rpcError = null; state.deletedUsers = []; state.roleCodes = ["platform_owner"]; db.auth.admin.createUser.mockClear(); db.auth.admin.deleteUser.mockClear(); db.auth.admin.listUsers.mockClear(); db.rpc.mockClear(); });

describe("Stage 4F-4 organization administration", () => {
  it("allows explicit Platform Owner organization creation", async () => {
    const route = await import("../../app/api/admin/create-organization/route.ts");
    const response = await route.POST(req("POST", { organization_name: "New", organization_code: "NEW", hostname: "new.example.test", slug: "new", company_name: "New Co", company_code: "NC", admin_name: "Admin", admin_email: "new@example.test", admin_password: "synthetic-password" }));
    expect(response.status).toBe(200);
    expect(state.writes).toContainEqual({ table: "user_roles", op: "insert", payload: { user_id: "user-new", role_id: "role-org-new", organization_id: "org-new" } });
    expect(state.rpcCalls[0].args).toMatchObject({ _organization_code: "NEW", _hostname: "new.example.test", _slug: "new" });
    expect((await response.json()).login_url).toBe("https://new.example.test/login");
  });
  it("normalizes local hostnames and displays a local login URL", async () => {
    const route = await import("../../app/api/admin/create-organization/route.ts");
    const response = await route.POST(req("POST", { organization_name: "Local", organization_code: "LOCAL", hostname: "ABC.LOCALHOST:3000", slug: "abc", company_name: "Local Co", company_code: "LC", admin_name: "Admin", admin_email: "local@example.test", admin_password: "synthetic-password" }));
    expect(response.status).toBe(200);
    expect(state.rpcCalls[0].args).toMatchObject({ _hostname: "abc.localhost", _slug: "abc" });
    expect((await response.json()).login_url).toBe("http://abc.localhost:3000/login");
  });
  it("returns a clear conflict without replacing another workspace mapping", async () => {
    const route = await import("../../app/api/admin/create-organization/route.ts");
    state.rpcError = { code: "23505", message: "duplicate key violates organization_domains_hostname_unique" };
    const response = await route.POST(req("POST", { organization_name: "Conflict", organization_code: "CONFLICT", hostname: "abc.localhost", slug: "abc", company_name: "Conflict Co", company_code: "CC", admin_name: "Admin", admin_email: "conflict@example.test", admin_password: "synthetic-password" }));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Workspace hostname or slug is already in use." });
    expect(state.deletedUsers).toEqual(["user-new"]);
  });
  it("provisions the complete control plane through the tenant RPC", async () => {
    const route = await import("../../app/api/admin/create-organization/route.ts");
    const response = await route.POST(req("POST", { organization_name: "New", organization_code: "NEW", company_name: "New Co", company_code: "NC", admin_name: "Admin", admin_email: "new@example.test", admin_password: "synthetic-password", hostname: "new.example.test", slug: "new", site_name: "Main Site", site_code: "MAIN", module_codes: ["organizations"] }));
    expect(response.status).toBe(200);
    expect(state.writes).toContainEqual({ table: "user_roles", op: "insert", payload: { user_id: "user-new", role_id: "role-org-new", organization_id: "org-new" } });
    expect(state.rpcCalls[0]).toMatchObject({ name: "provision_organization_control_plane", args: { _actor_user_id: "actor", _tenant_admin_user_id: "user-new", _hostname: "new.example.test", _slug: "new", _module_codes: ["organizations"] } });
  });
  it("rejects incomplete control-plane input before Auth or database writes", async () => {
    const route = await import("../../app/api/admin/create-organization/route.ts");
    const response = await route.POST(req("POST", { organization_name: "New", organization_code: "NEW", company_name: "New Co", company_code: "NC", admin_name: "Admin", admin_email: "new@example.test", admin_password: "synthetic-password", hostname: "new.example.test" }));
    expect(response.status).toBe(400);
    expect(state.writes).toHaveLength(0);
    expect(state.rpcCalls).toHaveLength(0);
    expect(db.auth.admin.createUser).not.toHaveBeenCalled();
  });
  it("rejects the old non-transactional shape before Auth or database writes", async () => {
    const route = await import("../../app/api/admin/create-organization/route.ts");
    const response = await route.POST(req("POST", { organization_name: "New", organization_code: "NEW", company_name: "New Co", company_code: "NC", admin_name: "Admin", admin_email: "new@example.test", admin_password: "synthetic-password" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: expect.stringMatching(/hostname and slug/i) });
    expect(state.writes).toHaveLength(0);
    expect(state.rpcCalls).toHaveLength(0);
    expect(db.auth.admin.listUsers).not.toHaveBeenCalled();
    expect(db.auth.admin.createUser).not.toHaveBeenCalled();
  });
  it("compensates a newly created Auth user when atomic control-plane provisioning fails", async () => {
    const route = await import("../../app/api/admin/create-organization/route.ts");
    state.rpcError = { message: "synthetic RPC failure" };
    const response = await route.POST(req("POST", { organization_name: "New", organization_code: "NEW", company_name: "New Co", company_code: "NC", admin_name: "Admin", admin_email: "new@example.test", admin_password: "synthetic-password", hostname: "new.example.test", slug: "new" }));
    expect(response.status).toBe(500);
    expect(state.writes).toHaveLength(0);
    expect(state.deletedUsers).toEqual(["user-new"]);
  });
  it("keeps the candidate provisioning RPC server-only and tenant-aware", () => {
    const sql = fs.readFileSync(new URL("../../supabase/migrations/202611260002_provision_organization_control_plane.sql", import.meta.url), "utf8");
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = public, pg_catalog");
    expect(sql).toContain("auth.users");
    expect(sql).toContain("organization_memberships");
    expect(sql).toContain("organization_modules");
    expect(sql).toContain("grant execute on function public.provision_organization_control_plane");
    expect(sql).toContain("to service_role");
    expect(sql).toContain("revoke all on function public.provision_organization_control_plane");
    expect(sql).not.toMatch(/grant execute on function[\s\S]*to (public|anon|authenticated)/i);
  });
  it("provisions an organization-owned Super Admin role and only ready-module permissions", () => {
    const sql = fs.readFileSync(new URL("../../supabase/migrations/202611270003_provision_organization_super_admin_access.sql", import.meta.url), "utf8");
    expect(sql).toContain("organization_id, role_id, module_code, action_code, allowed");
    expect(sql).toContain("organization_id = v_organization_id and role_code = 'super_admin'");
    expect(sql).toContain("array['companies', 'sites', 'users', 'tenant_branding']");
    expect(sql).toContain("('companies','view')");
    expect(sql).toContain("('tenant_branding','edit')");
    expect(sql).toContain("on conflict (organization_id, user_id)");
    expect(sql).toContain("on conflict do nothing");
    expect(sql).toContain("revoke all on function public.provision_organization_control_plane");
    expect(sql).toContain(") to service_role;");
  });
  it("rejects non-Platform Owner creation before provisioning", async () => {
    const route = await import("../../app/api/admin/create-organization/route.ts"); state.roleCodes = ["super_admin"];
    expect((await route.POST(req("POST", { organization_name: "X", organization_code: "X", company_name: "X", company_code: "X", admin_name: "X", admin_email: "x@test", admin_password: "x" }))).status).toBe(403);
    expect(state.writes).toHaveLength(0);
  });
  it("keeps ordinary Super Admin organization detail scoped", async () => {
    const route = await import("../../app/api/organizations/[id]/detail/route.ts"); state.roleCodes = ["super_admin"];
    expect((await route.GET(req("GET"), params("org-b"))).status).toBe(404);
  });
  it("updates only an explicitly addressed organization in Platform Owner scope", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/route.ts");
    expect((await route.PUT(req("PUT", { name: "B2", code: "B2" }), params("org-b"))).status).toBe(200);
    expect(state.writes.find((w) => w.table === "organizations" && w.op === "update").filters).toContainEqual(["id", "org-b"]);
  });
});
