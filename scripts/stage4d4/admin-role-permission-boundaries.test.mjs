import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { roleCodes: ["platform_owner"], tenantOrg: "org-a", writes: [] };
const rows = {
  roles: [
    { id: "role-a", organization_id: "org-a", role_name: "A Role", role_code: "role_a", status: "active", is_system_role: false },
    { id: "role-b", organization_id: "org-b", role_name: "B Role", role_code: "role_b", status: "active", is_system_role: false },
  ],
  role_permissions: [{ id: "permission-a", organization_id: "org-a", role_id: "role-a", module_code: "hr", action_code: "view" }],
};
function query(table) {
  let data = JSON.parse(JSON.stringify(rows[table] || []));
  const filters = [];
  const q = {
    select() { return q; },
    eq(key, value) { filters.push({ key, value }); data = data.filter((row) => row[key] === value); return q; },
    is(key, value) { filters.push({ key, value }); data = data.filter((row) => row[key] === null); return q; },
    in(key, values) { filters.push({ key, values }); data = data.filter((row) => values.includes(row[key])); return q; },
    order() { return q; },
    maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
    single() { return Promise.resolve({ data: data[0] || { id: "role-created" }, error: null }); },
    insert(payload) { state.writes.push({ table, op: "insert", payload }); return q; },
    delete() { state.writes.push({ table, op: "delete", filters }); return q; },
    then(resolve, reject) { return Promise.resolve({ data, error: null }).then(resolve, reject); },
  };
  return q;
}
const db = { from: query };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  loadPermissionContext: vi.fn(async () => state.roleCodes.includes("platform_owner")
    ? { user: { id: "owner", email: "owner@example.test" }, roleCodes: state.roleCodes, permissions: [] }
    : { response: new Response(JSON.stringify({ error: "Platform Owner access required." }), { status: 403 }) }),
  requirePermission: vi.fn(async (_request, moduleCode) => state.roleCodes.includes("super_admin")
    ? { user: { id: "tenant-admin", email: "tenant@example.test" }, roleCodes: state.roleCodes, permissions: [{ module_code: moduleCode, action_code: "view", allowed: true }, { module_code: moduleCode, action_code: "add", allowed: true }, { module_code: moduleCode, action_code: "edit", allowed: true }], tenantContext: { organizationId: state.tenantOrg } }
    : { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) }),
}));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => undefined) }));
function request(body, method = "POST") {
  return new Request("http://a.example.test/api/admin", { method, headers: { host: "a.example.test", authorization: "Bearer synthetic", "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
}
beforeEach(() => { state.roleCodes = ["platform_owner"]; state.tenantOrg = "org-a"; state.writes = []; });

describe("Stage 4 admin Platform Owner role boundaries", () => {
  it("allows only the built-in Platform Owner to read/create roles and update permissions", async () => {
    const roles = await import("../../app/api/admin/roles/route.ts");
    expect((await roles.GET(request(undefined, "GET"))).status).toBe(200);
    const created = await roles.POST(request({ role_name: "Synthetic Role", role_code: "synthetic_role" }));
    expect(created.status).toBe(200);
    const permissions = await import("../../app/api/admin/permissions/route.ts");
    const updated = await permissions.PUT(request({ role_id: "role-a", visible_module_codes: ["hr"], permissions: [{ module_code: "hr", action_code: "view", allowed: true }] }, "PUT"));
    expect(updated.status).toBe(200);
    expect(state.writes.some((write) => write.table === "roles" && write.op === "insert")).toBe(true);
    expect(state.writes.some((write) => write.table === "role_permissions")).toBe(true);
  });

  it("scopes tenant role and permission operations to the hostname tenant", async () => {
    state.roleCodes = ["super_admin"];
    const roles = await import("../../app/api/admin/roles/route.ts");
    const permissions = await import("../../app/api/admin/permissions/route.ts");
    const listed = await roles.GET(request(undefined, "GET"));
    expect(listed.status).toBe(200);
    expect((await listed.json()).roles.map((role) => role.organization_id)).toEqual(["org-a"]);

    const created = await roles.POST(request({ role_name: "Tenant Role", role_code: "tenant_role" }));
    expect(created.status).toBe(200);
    expect(state.writes.some((write) => write.table === "roles" && write.payload.organization_id === "org-a")).toBe(true);

    const foreignUpdate = await permissions.PUT(request({ role_id: "role-b", permissions: [] }, "PUT"));
    expect(foreignUpdate.status).toBe(404);
    expect(state.writes.filter((write) => write.table === "role_permissions")).toEqual([]);
  });
});
