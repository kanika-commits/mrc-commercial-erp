import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { writes: [], host: "a.example.test" };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" }],
  organizations: [{ id: "org-a", status: "active", slug: "a" }, { id: "org-b", status: "active", slug: "b" }],
  profiles: [{ id: "user-a", email: "a@example.test", full_name: "A User", status: "active" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [{ role_id: "role-a", module_code: "notifications", action_code: "view", allowed: true }],
  user_permissions: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: null, site_id: null }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  hr_employees: [], organization_modules: [], labour_site_configurations: [], labour_organization_configurations: [],
  companies: [], sites: [],
  work_orders: [{ id: "wo-a", organization_id: "org-a", status: "active", approval_status: "pending" }, { id: "wo-b", organization_id: "org-b", status: "active", approval_status: "pending" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a", status: "active" }, { id: "vendor-b", organization_id: "org-b", status: "active" }],
  user_notifications: [
    { id: "notification-a", organization_id: "org-a", recipient_user_id: "user-a", notification_type: "work_order_submitted_for_approval", title: "A pending", message: "A only", related_entity_type: "work_order", related_entity_id: "wo-a", is_read: false, read_at: null, created_at: "2026-01-02" },
    { id: "notification-a-foreign-entity", organization_id: "org-a", recipient_user_id: "user-a", notification_type: "work_order_submitted_for_approval", title: "Foreign entity", message: "Must not leak B", related_entity_type: "work_order", related_entity_id: "wo-b", is_read: false, read_at: null, created_at: "2026-01-03" },
    { id: "notification-b", organization_id: "org-b", recipient_user_id: "user-a", notification_type: "work_order_submitted_for_approval", title: "B secret", message: "B only", related_entity_type: "work_order", related_entity_id: "wo-b", is_read: false, read_at: null, created_at: "2026-01-04" },
  ],
};

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = clone(rows[table] || []);
  let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; },
    neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    ilike(key, value) { const expected = String(value).replace(/%/g, "").toLowerCase(); result = result.filter((row) => String(valueAt(row, key) || "").toLowerCase().includes(expected)); return q; },
    in(key, values) { result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    or() { return q; },
    order(key, options = {}) { result.sort((a, b) => options.ascending ? String(a[key]).localeCompare(String(b[key])) : String(b[key]).localeCompare(String(a[key]))); return q; },
    limit(value) { result = result.slice(0, value); return q; },
    update(payload) { mutation = { table, op: "update", payload, filters: [] }; state.writes.push(mutation); return q; },
    maybeSingle() {
      if (mutation && result.length === 0) state.writes = state.writes.filter((write) => write !== mutation);
      return Promise.resolve({ data: result[0] || null, error: null });
    },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}

const db = { from: query };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  loadPermissionContext: vi.fn(async () => state.host === "unknown.example.test"
    ? ({ response: new Response(JSON.stringify({ error: "Tenant context could not be verified." }), { status: 403 }) })
    : ({ user: { id: "user-a", email: "a@example.test" }, roleCodes: ["super_admin"], permissions: [{ module_code: "notifications", action_code: "view", allowed: true }, { module_code: "work_orders", action_code: "view", allowed: true }, { module_code: "vendors", action_code: "view", allowed: true }], tenantContext: { organizationId: "org-a" } })),
  requireAnyPermission: vi.fn(async () => ({ user: { id: "user-a", email: "a@example.test" }, roleCodes: ["super_admin"], permissions: [{ module_code: "notifications", action_code: "view", allowed: true }, { module_code: "work_orders", action_code: "view", allowed: true }, { module_code: "vendors", action_code: "view", allowed: true }] })),
}));

function request(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
beforeEach(() => { state.host = "a.example.test"; state.writes = []; });

describe("Stage 4 notification organization boundaries", () => {
  it("returns only the selected hostname organization and filters lifecycle entities by that organization", async () => {
    const route = await import("../../app/api/notifications/route.ts");
    const response = await route.GET(request("http://a.example.test/api/notifications"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.notifications.map((notification) => notification.id)).toEqual(["notification-a"]);
    expect(JSON.stringify(body)).not.toContain("B secret");
    expect(JSON.stringify(body)).not.toContain("wo-b");
  });

  it("updates only a tenant-owned notification and rejects a foreign notification without a write", async () => {
    const route = await import("../../app/api/notifications/route.ts");
    const own = await route.PATCH(request("http://a.example.test/api/notifications", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "notification-a" }) }));
    expect(own.status).toBe(200);
    expect(state.writes[0]).toMatchObject({ table: "user_notifications", op: "update", payload: { is_read: true } });
    const before = state.writes.length;
    const foreign = await route.PATCH(request("http://a.example.test/api/notifications", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "notification-b" }) }));
    expect(foreign.status).toBe(404);
    expect(state.writes.length).toBe(before);
  });

  it("fails closed for an unknown hostname before reading or mutating notifications", async () => {
    const route = await import("../../app/api/notifications/route.ts");
    state.host = "unknown.example.test";
    expect((await route.GET(request("http://unknown.example.test/api/notifications"))).status).toBe(403);
    expect((await route.PATCH(request("http://unknown.example.test/api/notifications", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "notification-a" }) }))).status).toBe(403);
    expect(state.writes).toEqual([]);
  });

  it("returns notification counts only for the authorized organization", async () => {
    const route = await import("../../app/api/notifications/counts/route.ts");
    const response = await route.GET(request("http://a.example.test/api/notifications/counts"));
    const body = await response.json();
    expect(response.status, JSON.stringify(body)).toBe(200);
    expect(body.pendingWorkOrders).toBe(1);
    expect(body.totalVendors).toBe(1);
    expect(JSON.stringify(body)).not.toContain("org-b");
  });
});
