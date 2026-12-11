import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test" };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }],
  organizations: [{ id: "org-a", status: "active", slug: "a" }, { id: "org-b", status: "active", slug: "b" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "Company A", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "Company B", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "company-a", site_name: "Site A", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: "company-b", site_name: "Site B", status: "active" }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "A/WO/1", status: "active", approval_status: "approved" }, { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", wo_number: "B/WO/1", status: "active", approval_status: "approved" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "Vendor A", status: "active" }, { id: "vendor-b", organization_id: "org-b", vendor_name: "Vendor B", status: "active" }],
  invoices: [], ra_bills: [],
};
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || []));
  const q = {
    select() { return q; }, eq(key, value) { result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    ilike() { return q; }, neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    order() { return q; }, limit() { return q; }, maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
  };
  return q;
}
const db = { from: query };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requireAnyPermission: vi.fn(async () => ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] })) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";

const req = (host) => new Request(`http://${host}/api/commercial/create-lookups`, { headers: { host, authorization: "Bearer synthetic" } });
beforeEach(() => { state.host = "a.example.test"; });

describe("Commercial lookup organization boundaries", () => {
  it("returns only Organization A companies, Sites, Work Orders, and vendors", async () => {
    const route = await import("../../app/api/commercial/create-lookups/route.ts");
    const response = await route.GET(req("a.example.test"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.companies.map((row) => row.id)).toEqual(["company-a"]);
    expect(body.sites.map((row) => row.id)).toEqual(["site-a"]);
    expect(body.work_orders.map((row) => row.id)).toEqual(["wo-a"]);
    expect(body.purchase_order_vendors.map((row) => row.id)).toEqual(["vendor-a"]);
    expect(JSON.stringify(body)).not.toContain("Organization B");
    expect(JSON.stringify(body)).not.toContain("Vendor B");
  });

  it("rejects an unknown host before returning lookup data", async () => {
    const route = await import("../../app/api/commercial/create-lookups/route.ts");
    expect((await route.GET(req("unknown.example.test"))).status).toBe(403);
  });
});
