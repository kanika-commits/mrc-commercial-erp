import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { userId: "user-a", host: "mrc.local", queries: [] };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service-role-key";
const data = {
  organization_domains: [{ hostname: "mrc.local", organization_id: "org-a", status: "active", is_primary: true, slug: "mrc" }],
  organizations: [{ id: "org-a", slug: "mrc", status: "active" }, { id: "org-b", slug: "other", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [], organization_modules: [], user_permissions: [], roles: [], role_permissions: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-shared" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", company_code: "A", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "B Company", company_code: "B", status: "active" }],
  sites: [{ id: "site-shared", organization_id: "org-a", company_id: "company-b", site_name: "Shared A Site", site_code: "SH", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: "company-b", site_name: "B Site", site_code: "B", status: "active" }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-shared", wo_number: "A-1", status: "active", approval_status: "approved", wo_type: "Contractor" }, { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", wo_number: "B-1", status: "active", approval_status: "approved", wo_type: "Contractor" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "A Vendor", status: "active" }, { id: "vendor-b", organization_id: "org-b", vendor_name: "B Vendor", status: "active" }],
  work_order_vendors: [], work_order_documents: [], work_order_item_masters: [{ id: "item-a", organization_id: "org-a", item_header: "A Item", description: "A", unit: "EA", mode_of_measurement: "Each", status: "active" }],
  procurement_company_letterheads: [], company_po_terms_templates: [], company_gst_registrations: [], company_billing_addresses: [], site_delivery_locations: [], site_contacts: [], vendor_contacts: [],
};
function emptyQuery(table) {
  let result = [...(data[table] || [])]; const filters = [];
  const q = { select() { return q; }, eq(k, v) { filters.push(["eq", k, v]); result = result.filter((r) => r[k] === v); return q; }, in(k, vs) { filters.push(["in", k, vs]); result = result.filter((r) => vs.includes(r[k])); return q; }, neq(k, v) { result = result.filter((r) => r[k] !== v); return q; }, not() { return q; }, or() { return q; }, is() { return q; }, ilike() { return q; }, order() { return q; }, range() { return q; }, limit() { return q; }, maybeSingle() { state.queries.push({ table, filters }); return Promise.resolve({ data: result[0] || null, error: null }); }, then(resolve, reject) { state.queries.push({ table, filters }); return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); } }; return q;
}
const db = { from: emptyQuery, storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "synthetic" }, error: null }) }) } };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => ({ user: { id: state.userId, email: "a@test" }, permissions: [], roleCodes: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-shared"], isGlobalAccess: false })), hasServerPermission: vi.fn(() => true) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ roleCodes: [], permissions: [], organizations: ["org-a"] })) }));
const request = () => new Request(`http://${state.host}/api/work-orders`, { headers: { host: state.host, authorization: "Bearer synthetic" } });
beforeEach(() => { state.host = "mrc.local"; state.userId = "user-a"; state.queries = []; });

describe("Stage 4D-6R register/lookups", () => {
  it("normalizes verified membership identities and rejects inactive or mismatched rows", async () => {
    const { resolveTenantContext } = await import("../../lib/serverTenantContext.ts");
    const user = { id: "user-a", email: "a@test" };
    const context = await resolveTenantContext(db, user, { organizationId: "org-a", contextSource: "hostname" });
    expect(context.organizationId).toBe("org-a");
    expect(context.membershipStatus).toBe("active");
    data.organization_memberships[0].membership_status = "suspended";
    await expect(resolveTenantContext(db, user, { organizationId: "org-a", contextSource: "hostname" })).rejects.toMatchObject({ code: "INACTIVE_MEMBERSHIP" });
    data.organization_memberships[0].membership_status = "active";
    data.organization_memberships[0].user_id = "user-b";
    await expect(resolveTenantContext(db, user, { organizationId: "org-a", contextSource: "hostname" })).rejects.toMatchObject({ code: "MEMBERSHIP_MISMATCH" });
    data.organization_memberships[0].user_id = "user-a";
  });
  it("runs register GET with real tenant resolution and excludes foreign rows", async () => {
    const { GET } = await import("../../app/api/work-orders/register/route.ts"); const response = await GET(request()); expect(response.status).toBe(200); const body = await response.json(); expect(body.rows.map((r) => r.id)).toEqual(["wo-a"]); expect(JSON.stringify(body)).not.toContain("wo-b"); expect(state.queries.some((q) => q.table === "work_orders" && q.filters.some((f) => f[1] === "organization_id" && f[2] === "org-a"))).toBe(true);
  });
  it("runs creation lookups with real tenant resolution and keeps authorized shared sites", async () => {
    const { GET } = await import("../../app/api/work-orders/create-lookups/route.ts"); const response = await GET(request()); expect(response.status).toBe(200); const body = await response.json(); expect(body.companies.map((r) => r.id)).toEqual(["company-a"]); expect(body.sites.map((r) => r.id)).toContain("site-shared"); expect(body.sites.map((r) => r.id)).not.toContain("site-b"); expect(body.vendors.map((r) => r.id)).toEqual(["vendor-a"]);
  });
  it("fails closed for unknown host and mismatched membership", async () => {
    const { GET } = await import("../../app/api/work-orders/register/route.ts"); state.host = "unknown.local"; expect((await GET(request())).status).toBe(403); state.host = "mrc.local"; state.userId = "user-b"; expect((await GET(request())).status).toBe(403);
  });
});
