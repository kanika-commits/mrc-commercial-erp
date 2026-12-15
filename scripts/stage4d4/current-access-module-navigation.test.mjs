import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { roleCodes: ["super_admin"], userId: "actor" };
const tables = {
  profiles: [{ id: "actor", email: "actor@test", full_name: "Actor", status: "active" }],
  user_roles: [{ user_id: "actor", role_id: "role-super" }],
  roles: [{ id: "role-super", role_code: "super_admin", status: "active" }],
  role_permissions: [
    { role_id: "role-super", module_code: "users", action_code: "view", allowed: true },
    { role_id: "role-super", module_code: "companies", action_code: "view", allowed: true },
    { role_id: "role-super", module_code: "sites", action_code: "view", allowed: true },
  ],
  user_permissions: [],
  user_access_assignments: [
    { user_id: "actor", organization_id: "org-a", company_id: "company-a", site_id: "site-a" },
    { user_id: "other", organization_id: "org-b", company_id: "company-b", site_id: "site-b" },
  ],
  organization_memberships: [
    { user_id: "actor", organization_id: "org-a", membership_status: "active", membership_type: "member" },
  ],
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }],
  organization_domains: [{ hostname: "mrc.local", organization_id: "org-a", status: "active" }],
  organization_modules: [
    { organization_id: "org-a", module_code: "companies", enabled: true },
    { organization_id: "org-a", module_code: "sites", enabled: true },
    { organization_id: "org-b", module_code: "work_orders", enabled: true },
  ],
  hr_employees: [], labour_site_configurations: [], labour_organization_configurations: [],
  erp_module_groups: [{ id: "g1", module_code: "purchase", module_name: "Wrong", route: "/modules/purchase", sort_order: 1, status: "active" }],
  erp_modules: [{ id: "m1", module_group: "purchase", module_code: "work_orders", module_name: "Work Orders", route: "/work-orders", sort_order: 1, status: "active" }],
};
function clone(v) { return JSON.parse(JSON.stringify(v)); }
function query(table) {
  let rows = clone(tables[table] || []);
  const q = {
    select() { return q; },
    eq(k, v) { rows = rows.filter((r) => r[k] === v); return q; },
    in(k, values) { rows = rows.filter((r) => values.includes(r[k])); return q; },
    order() { return q; }, limit() { return q; },
    then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
    maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); },
  };
  return q;
}
const db = { from: query, auth: { getUser: vi.fn(async () => ({ data: { user: { id: state.userId, email: "actor@test" } }, error: null })) } };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
const request = (url, host = "mrc.local") => new Request(`http://${host}${url}`, { headers: { authorization: "Bearer synthetic", host } });
beforeEach(() => { state.roleCodes = ["super_admin"]; state.userId = "actor"; });

describe("Stage 4F-9 read APIs", () => {
  it("returns only the authenticated caller's organization scope and ignores forged IDs", async () => {
    const route = await import("../../app/api/admin/current-access/route.ts");
    const response = await route.GET(request("/api/admin/current-access?user_id=other&organization_id=org-b"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.organizations).toEqual(["org-a"]);
    expect(body.companies).toEqual(["company-a"]);
    expect(body.sites).toEqual(["site-a"]);
    expect(body.enabledModules).toEqual(["companies", "sites"]);
    expect(JSON.stringify(body)).not.toContain("org-b");
  });

  it("does not leak another organization's enabled modules into the tenant access response", async () => {
    const route = await import("../../app/api/admin/current-access/route.ts");
    const response = await route.GET(request("/api/admin/current-access"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.enabledModules).not.toContain("work_orders");
  });

  it("uses the trusted built-in Platform Owner role for broader authority", async () => {
    const route = await import("../../app/api/admin/current-access/route.ts");
    state.roleCodes = ["platform_owner"];
    tables.roles = [{ id: "role-super", role_code: "platform_owner", status: "active" }];
    const response = await route.GET(request("/api/admin/current-access?role=platform_owner&organization_id=org-b", "platform.example.test"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.isGlobalAccess).toBe(true);
    expect(body.organizations).toEqual([]);
  });

  it("resolves Platform Owner browser access into the explicit tenant context on a tenant hostname", async () => {
    const route = await import("../../app/api/admin/current-access/route.ts");
    state.roleCodes = ["platform_owner"];
    tables.roles = [{ id: "role-super", role_code: "platform_owner", status: "active" }];
    const response = await route.GET(request("/api/admin/current-access", "mrc.local"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.tenantContext.scope).toBe("organization");
    expect(body.organizations).toEqual(["org-a"]);
    expect(body.enabledModules).toEqual(["companies", "sites"]);
    expect(body.tenantContext.organizationId).toBe("org-a");
  });

  it("returns a professional denial for a true non-member", async () => {
    const route = await import("../../app/api/admin/current-access/route.ts");
    state.roleCodes = ["super_admin"];
    tables.roles = [{ id: "role-super", role_code: "super_admin", status: "active" }];
    tables.organization_memberships = [];
    const response = await route.GET(request("/api/admin/current-access", "mrc.local"));
    const body = await response.json();
    expect(response.status).toBe(403);
    expect(body.error).toMatch(/not a member of the workspace/i);
  });

  it("serves global approved module metadata without tenant data or selection", async () => {
    const route = await import("../../app/api/admin/module-navigation/route.ts");
    const response = await route.GET();
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.groups.some((group) => group.module_code === "purchase")).toBe(true);
    expect(body.modules.some((module) => module.route === "/work-orders")).toBe(true);
    expect(JSON.stringify(body)).not.toContain("org-a");
    expect(JSON.stringify(body)).not.toContain("org-b");
  });
});
