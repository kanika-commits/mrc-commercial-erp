import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { roleCodes: ["platform_owner"], writes: [] };
const tables = {
  organizations: [
    { id: "org-a", name: "A", code: "A", status: "active" },
    { id: "org-b", name: "B", code: "B", status: "active" },
  ],
  user_access_assignments: [
    { user_id: "actor", organization_id: "org-a", company_id: null, site_id: null },
    { user_id: "target", organization_id: "org-a", company_id: "company-a", site_id: "site-a" },
    { user_id: "target", organization_id: "org-b", company_id: "company-b", site_id: "site-b" },
  ],
  companies: [
    { id: "company-a", organization_id: "org-a", company_name: "A Co", company_code: "A", status: "active" },
    { id: "company-b", organization_id: "org-b", company_name: "B Co", company_code: "B", status: "active" },
  ],
  sites: [
    { id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site", site_code: "AS", status: "active" },
    { id: "site-b", organization_id: "org-b", company_id: "company-b", site_name: "B Site", site_code: "BS", status: "active" },
  ],
  profiles: [
    { id: "target", email: "target@test", full_name: "Target", status: "active" },
    { id: "member-only", email: "member@test", full_name: "Member Only", status: "active" },
  ],
  organization_memberships: [{ user_id: "member-only", organization_id: "org-a", membership_status: "active" }],
  user_roles: [{ user_id: "target", role_id: "role-member" }],
  roles: [{ id: "role-member", role_name: "Member", role_code: "member", status: "active" }],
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
const db = { from: query };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  loadPermissionContext: vi.fn(async () => ({
    user: { id: "actor", email: "actor@test" },
    roleCodes: state.roleCodes,
    permissions: [{ module_code: "organizations", action_code: "view", allowed: true }, { module_code: "users", action_code: "view", allowed: true }],
    organizations: ["org-a"], companies: [], sites: [], enabledModules: [], isGlobalAccess: state.roleCodes.includes("platform_owner"),
  })),
  hasServerPermission: vi.fn(() => true),
  requirePermission: vi.fn(async () => ({
    user: { id: "actor", email: "actor@test" }, roleCodes: state.roleCodes,
    permissions: [{ module_code: "users", action_code: "view", allowed: true }, { module_code: "organizations", action_code: "view", allowed: true }],
  })),
}));
vi.mock("@/lib/serverTenantContext", () => ({
  resolveTenantContextForRequest: vi.fn(async () => ({ organizationId: "org-a" })),
}));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
const request = (url) => new Request(`http://mrc.local${url}`, { headers: { authorization: "Bearer synthetic", host: "mrc.local" } });
const params = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.roleCodes = ["platform_owner"]; state.writes = []; });

describe("Stage 4F-8 organization read boundaries", () => {
  it("partitions the Platform Owner user directory by explicit organization", async () => {
    const route = await import("../../app/api/admin/users/route.ts");
    const response = await route.GET(request("/api/admin/users?organization_id=org-a"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.organizations.map((row) => row.id)).toEqual(["org-a"]);
    expect(body.accessRows.every((row) => row.organization_id === "org-a")).toBe(true);
    expect(JSON.stringify(body)).not.toContain("org-b");
  });

  it("includes an active tenant member even when legacy access assignments are absent", async () => {
    const route = await import("../../app/api/admin/users/route.ts");
    const response = await route.GET(request("/api/admin/users?organization_id=org-a"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.profiles.map((row) => row.id)).toContain("member-only");
    expect(body.profiles.map((row) => row.id)).not.toContain("org-b");
  });

  it("rejects an invalid Platform Owner selection before returning directory data", async () => {
    const route = await import("../../app/api/admin/users/route.ts");
    expect((await route.GET(request("/api/admin/users"))).status).toBe(400);
    expect((await route.GET(request("/api/admin/users?organization_id=missing"))).status).toBe(404);
  });

  it("keeps a multi-organization user partitioned to the selected organization", async () => {
    const route = await import("../../app/api/admin/users/route.ts");
    state.roleCodes = ["super_admin"];
    const response = await route.GET(request("/api/admin/users?organization_id=org-a"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.accessRows).toContainEqual({ user_id: "target", organization_id: "org-a", company_id: "company-a", site_id: "site-a" });
    expect(body.accessRows.every((row) => row.organization_id === "org-a")).toBe(true);
  });

  it("returns only authorized organization detail and keeps legacy-mismatched sites organization-scoped", async () => {
    const route = await import("../../app/api/organizations/[id]/detail/route.ts");
    state.roleCodes = ["super_admin"];
    const response = await route.GET(request("/api/organizations/org-a/detail"), params("org-a"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.organization.id).toBe("org-a");
    expect(body.companies.map((row) => row.id)).toEqual(["company-a"]);
    expect(JSON.stringify(body)).not.toContain("org-b");
  });

  it("rejects foreign organization detail before querying its records", async () => {
    const route = await import("../../app/api/organizations/[id]/detail/route.ts");
    state.roleCodes = ["super_admin"];
    expect((await route.GET(request("/api/organizations/org-b/detail"), params("org-b"))).status).toBe(404);
  });
});
