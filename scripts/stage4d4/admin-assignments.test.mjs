import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { writes: [], roleCodes: ["super_admin"] };
const rows = {
  user_access_assignments: [
    { user_id: "actor-a", organization_id: "org-a", company_id: null, site_id: null },
    { user_id: "target", organization_id: "org-a", company_id: "company-a", site_id: "site-a" },
    { user_id: "target", organization_id: "org-b", company_id: "company-b", site_id: "site-b" },
  ],
  companies: [{ id: "company-a", organization_id: "org-a" }, { id: "company-b", organization_id: "org-b" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: null }, { id: "site-b", organization_id: "org-b", company_id: "company-b" }],
  profiles: [{ id: "target", email: "target@example.test", full_name: "Target", status: "active" }],
  user_roles: [{ user_id: "target", role_id: "role-member" }],
  roles: [{ id: "role-member", role_code: "super_admin", organization_id: "org-a" }],
  user_permissions: [],
  organizations: [],
};
function clone(x) { return JSON.parse(JSON.stringify(x)); }
function query(table) {
  let data = clone(rows[table] || []); const filters = [];
  const q = {
    select() { return q; }, eq(k, v) { filters.push([k, v]); data = data.filter((r) => r[k] === v); return q; }, in(k, values) { filters.push([k, values]); data = data.filter((r) => values.includes(r[k])); return q; }, not() { return q; }, limit() { return q; }, order() { return q; }, or() { return q; },
    maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
    single() { return Promise.resolve({ data: data[0] || { id: "created" }, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data, error: null }).then(resolve, reject); },
    insert(payload) { state.writes.push({ table, op: "insert", payload }); return q; },
    update(payload) { state.writes.push({ table, op: "update", filters, payload }); return q; },
    delete() { state.writes.push({ table, op: "delete", filters }); return q; },
  }; return q;
}
const db = { from: query };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  requirePermission: vi.fn(async () => ({ user: { id: "actor-a", email: "actor@example.test" }, roleCodes: state.roleCodes, permissions: [{ module_code: "users", action_code: "edit", allowed: true }, { module_code: "users", action_code: "add", allowed: true }] })),
  requireAnyPermission: vi.fn(async () => ({ user: { id: "actor-a", email: "actor@example.test" }, roleCodes: state.roleCodes, permissions: [{ module_code: "users", action_code: "edit", allowed: true }] })),
}));
vi.mock("@/lib/adminUserScope", () => ({
  loadActorOrganizationScope: vi.fn(async () => ["org-a"]),
  canAccessTargetUser: vi.fn(async () => true),
  validateSubmittedUserScope: vi.fn(async (_admin, _actorScope, submitted) =>
    submitted.companyIds.includes("company-b") || submitted.siteIds.includes("site-b")
      ? { allowed: false, error: "Submitted assignment is outside the actor organization scope." }
      : { allowed: true }),
}));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
vi.mock("@/app/api/admin/users/_employeeLinking", () => ({ loadEmployeeLinkOptions: vi.fn(async () => []), loadLinkedEmployeeForUser: vi.fn(async () => null), setUserEmployeeLink: vi.fn(async () => ({ linked_employee_id: null, link_changed: false })) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
const request = (body) => new Request("http://mrc.local/api/admin/users/target", { method: "PUT", headers: { authorization: "Bearer synthetic", host: "mrc.local", "content-type": "application/json" }, body: JSON.stringify(body) });
const params = { params: Promise.resolve({ id: "target" }) };
const payload = (siteId = "site-a", companyId = "company-a") => ({ role_ids: ["role-member"], organization_ids: ["org-a"], company_ids: [companyId], site_ids: [siteId], user_permissions: [] });

beforeEach(() => { state.writes = []; state.roleCodes = ["super_admin"]; });

describe("Stage 4F-2 actual assignment handlers", () => {
  it("accepts an organization-level site and preserves other-organization assignments", async () => {
    const route = await import("../../app/api/admin/users/[id]/route.ts");
    const response = await route.PUT(request(payload("site-a")), params);
    expect(response.status).toBe(200);
    const deleteAccess = state.writes.find((w) => w.table === "user_access_assignments" && w.op === "delete");
    expect(deleteAccess.filters).toContainEqual(["organization_id", ["org-a"]]);
  });

  it("rejects foreign company and site IDs before assignment writes", async () => {
    const route = await import("../../app/api/admin/users/[id]/route.ts");
    const foreignResponse = await route.PUT(request(payload("site-b", "company-b")), params);
    expect(foreignResponse.status).toBe(403);
    expect(state.writes).toHaveLength(0);
  });

  it("returns no organization data when the actor has no organization assignment", async () => {
    const route = await import("../../app/api/admin/access-options/route.ts");
    const response = await route.GET(new Request("http://mrc.local/api/admin/access-options", { headers: { authorization: "Bearer synthetic", host: "mrc.local" } }));
    expect(response.status).toBe(200);
    expect((await response.json()).organizations).toEqual([]);
  });
});
