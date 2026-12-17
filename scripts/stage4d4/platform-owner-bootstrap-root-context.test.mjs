import { describe, expect, it, vi } from "vitest";

const state = { tenantResolverCalls: 0 };
const tables = {
  erp_module_groups: [{ id: "admin", module_code: "administration", module_name: "Administration", route: "/modules/administration", sort_order: 1, status: "active" }],
  erp_modules: [
    { id: "organizations", module_group: "administration", module_code: "organizations", module_name: "Organizations", route: "/organizations", sort_order: 1, status: "active" },
    { id: "users", module_group: "administration", module_code: "users", module_name: "Users", route: "/admin/users", sort_order: 2, status: "active" },
  ],
};

function query(table) {
  let rows = tables[table] || [];
  const q = {
    select() { return q; },
    eq(key, value) { rows = rows.filter((row) => row[key] === value); return q; },
    order() { return q; },
    then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
  };
  return q;
}

const db = {
  from: query,
  auth: { getUser: vi.fn(async () => ({ data: { user: { id: "platform-owner", email: "owner@example.test" } }, error: null })) },
};

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverAccountAccess", () => ({
  loadActiveAccountContext: vi.fn(async (_admin, user) => ({
    user,
    roleCodes: ["platform_owner"],
    permissions: [{ module_code: "*", action_code: "*", allowed: true }],
    organizations: [],
    companies: [],
    sites: [],
    enabledModules: [],
    isGlobalAccess: true,
    canAccessControlPlane: true,
  })),
}));
vi.mock("@/lib/serverTenantContext", () => ({
  resolveTenantContextForRequest: vi.fn(async (_admin, request) => {
    state.tenantResolverCalls += 1;
    if (request.headers.get("host") === "runtime.example.test") {
      return { organizationId: "org-runtime", scope: "organization", enabledModules: ["reports"] };
    }
    return null;
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";

describe("Platform Owner bootstrap root context", () => {
  it("keeps localhost in the global control plane even when it is a tenant hostname", async () => {
    const route = await import("../../app/api/admin/bootstrap/route.ts");
    const response = await route.GET(new Request("http://localhost:3000/api/admin/bootstrap", {
      headers: { host: "localhost", authorization: "Bearer synthetic" },
    }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.access.tenantContext.scope).toBe("platform");
    expect(body.access.tenantContext.organizationId).toBeNull();
    expect(body.access.organizations).toEqual([]);
    expect(body.access.canAccessControlPlane).toBe(true);
    expect(state.tenantResolverCalls).toBe(1);
    expect(body.moduleNavigation.modules.some((module) => module.module_code === "organizations")).toBe(true);
  });

  it("uses a verified tenant hostname for a Platform Owner workspace", async () => {
    const route = await import("../../app/api/admin/bootstrap/route.ts");
    const response = await route.GET(new Request("http://runtime.example.test/api/admin/bootstrap", {
      headers: { host: "runtime.example.test", authorization: "Bearer synthetic" },
    }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.access.tenantContext.scope).toBe("organization");
    expect(body.access.tenantContext.organizationId).toBe("org-runtime");
    expect(body.access.organizations).toEqual(["org-runtime"]);
    expect(body.access.canAccessControlPlane).toBe(true);
  });
});
