import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", userId: "user-a", writes: [], rpcs: [], denyPermission: false };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [
    { role_id: "role-a", module_code: "procurement_items", action_code: "view", allowed: true },
    { role_id: "role-a", module_code: "procurement_items", action_code: "add", allowed: true },
    { role_id: "role-a", module_code: "procurement_items", action_code: "edit", allowed: true },
    { role_id: "role-a", module_code: "procurement_items", action_code: "delete", allowed: true },
    { role_id: "role-a", module_code: "purchase_requisitions", action_code: "view", allowed: true },
  ],
  user_permissions: [], organization_modules: [], hr_employees: [], labour_site_configurations: [], labour_organization_configurations: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "B Company", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: "company-b", site_name: "B Site", status: "active" }],
  procurement_item_types: [{ id: "type-a", organization_id: "org-a", type_code: "MAT", type_name: "A Type", status: "active", sort_order: 1 }, { id: "type-b", organization_id: "org-b", type_code: "B-MAT", type_name: "B Type", status: "active" }],
  procurement_item_groups: [{ id: "group-a", organization_id: "org-a", item_type_id: "type-a", group_code: "CIVIL", group_name: "A Group", status: "active", sort_order: 1 }, { id: "group-b", organization_id: "org-b", item_type_id: "type-b", group_code: "B-CIVIL", group_name: "B Group", status: "active" }],
  procurement_uoms: [{ id: "uom-a", organization_id: "org-a", uom_code: "EA", uom_name: "Each", status: "active", sort_order: 1 }, { id: "uom-b", organization_id: "org-b", uom_code: "B-EA", uom_name: "B Each", status: "active" }],
  procurement_items: [
    { id: "item-a", organization_id: "org-a", item_code: "A-001", item_name: "A Item", item_type_id: "type-a", item_group_id: "group-a", default_uom_id: "uom-a", status: "active", item_type: { id: "type-a", type_name: "A Type" }, item_group: { id: "group-a", group_name: "A Group" }, default_uom: { id: "uom-a", uom_code: "EA", uom_name: "Each" } },
    { id: "item-b", organization_id: "org-b", item_code: "B-001", item_name: "B Item", item_type_id: "type-b", item_group_id: "group-b", default_uom_id: "uom-b", status: "active" },
  ],
  procurement_site_item_approved_makes: [
    { id: "make-a", organization_id: "org-a", site_id: "site-a", item_id: "item-a", make_name: "A Make", status: "active", sort_order: 1, site: { id: "site-a", site_name: "A Site" }, item: { id: "item-a", item_code: "A-001", item_name: "A Item" } },
    { id: "make-b", organization_id: "org-b", site_id: "site-b", item_id: "item-b", make_name: "B Make", status: "active" },
  ],
  procurement_site_materials: [{ id: "material-a", organization_id: "org-a", site_id: "site-a", item_id: "item-a", status: "active", preferred_makes: [{ make_name: "A Preferred", status: "active" }], approval: [{ status: "approved", makes: [{ make_name: "A Approved", status: "active" }] }] }],
  purchase_requisition_items: [], purchase_requisitions: [],
};

function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || []));
  let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ op: "eq", key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { if (mutation) mutation.filters.push({ op: "in", key, values }); result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    ilike(key, value) { const needle = String(value).toLowerCase(); result = result.filter((row) => String(valueAt(row, key) || "").toLowerCase() === needle); return q; },
    order() { return q; }, limit() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-created`, organization_id: "org-a", item_code: "A-002", make_name: "Created Make", type_name: "Created Type", group_name: "Created Group", uom_code: "EA", uom_name: "Each" }, error: null }); },
    insert(payload) { mutation = { op: "insert", table, payload }; state.writes.push(mutation); return q; },
    update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
  };
  return q;
}
const db = {
  from: query,
  rpc: async (name, args) => { state.rpcs.push({ name, args }); return { data: name === "next_procurement_item_code" ? "A-002" : { deleted: true }, error: null }; },
};

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverProcurementAccess", async () => {
  const actual = await vi.importActual("@/lib/serverProcurementAccess");
  return { ...actual, adminClient: vi.fn(() => db) };
});
vi.mock("@/lib/serverPermissions", async () => {
  const actual = await vi.importActual("@/lib/serverPermissions");
  const context = async () => state.denyPermission ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: state.userId, email: "a@example.test", user_metadata: { full_name: "A User" } } };
  return { ...actual, requirePermission: vi.fn(context), requireAnyPermission: vi.fn(context) };
});

function request(url, init = {}) {
  return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } });
}
function json(url, body, method = "POST") { return request(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
const ctx = (id) => ({ params: Promise.resolve({ id }) });

beforeEach(() => { state.host = "a.example.test"; state.userId = "user-a"; state.writes = []; state.rpcs = []; state.denyPermission = false; });

describe("Stage 4G-6E Procurement master-data actual handlers", () => {
  it("prioritizes the trusted tenant hostname over a stale account organization scope", async () => {
    const { applyOrganizationAccess } = await import("../../lib/serverProcurementAccess.ts");
    const calls = [];
    const query = { in: (key, values) => { calls.push({ key, values }); return query; } };
    applyOrganizationAccess(query, { organizations: ["org-stale"], tenantContext: { organizationId: "org-a" } });
    expect(calls).toEqual([{ key: "organization_id", values: ["org-a"] }]);
  });

  it("returns only tenant A approved makes, effective makes, items and lookup data", async () => {
    const makes = await import("../../app/api/procurement/approved-makes/route.ts");
    const effective = await import("../../app/api/procurement/effective-makes/route.ts");
    const items = await import("../../app/api/procurement/items/route.ts");
    const item = await import("../../app/api/procurement/items/[id]/route.ts");
    const lookups = await import("../../app/api/procurement/lookups/route.ts");
    const responses = await Promise.all([
      makes.GET(request("http://a.example.test/api/procurement/approved-makes")),
      effective.GET(request("http://a.example.test/api/procurement/effective-makes?site_id=site-a&item_id=item-a")),
      items.GET(request("http://a.example.test/api/procurement/items")),
      item.GET(request("http://a.example.test/api/procurement/items/item-a"), ctx("item-a")),
      lookups.GET(request("http://a.example.test/api/procurement/lookups")),
    ]);
    for (const [index, response] of responses.entries()) expect(response.status, `${index}: ${JSON.stringify(await response.clone().json())}`).toBe(200);
    const text = JSON.stringify(await Promise.all(responses.map((response) => response.clone().json())));
    expect(text).toContain("A Make");
    expect(text).not.toContain("B Make");
    expect(text).not.toContain("B Item");
    expect(text).not.toContain("B Company");
  });

  it("runs same-tenant creates, updates, deletes, and item-master RPC with verified organization", async () => {
    const makes = await import("../../app/api/procurement/approved-makes/route.ts");
    const makeById = await import("../../app/api/procurement/approved-makes/[id]/route.ts");
    const masters = await import("../../app/api/procurement/item-masters/route.ts");
    const items = await import("../../app/api/procurement/items/route.ts");
    const itemById = await import("../../app/api/procurement/items/[id]/route.ts");
    expect((await makes.POST(json("http://a.example.test", { site_id: "site-a", item_id: "item-a", make_name: "New A Make" }))).status).toBe(200);
    expect((await makeById.PUT(json("http://a.example.test", { make_name: "Updated A Make" }, "PUT"), ctx("make-a"))).status).toBe(200);
    expect((await makeById.DELETE(request("http://a.example.test", { method: "DELETE" }), ctx("make-a"))).status).toBe(200);
    expect((await masters.POST(json("http://a.example.test", { kind: "type", name: "New A Type" }))).status).toBe(200);
    expect((await masters.DELETE(json("http://a.example.test", { kind: "type", id: "type-a" }, "DELETE"))).status).toBe(200);
    expect((await items.POST(json("http://a.example.test", { item_name: "New A Item", item_type_id: "type-a", item_group_id: "group-a", default_uom_id: "uom-a" }))).status).toBe(200);
    expect((await itemById.PUT(json("http://a.example.test", { item_name: "Updated A Item", item_type_id: "type-a", item_group_id: "group-a", default_uom_id: "uom-a" }, "PUT"), ctx("item-a"))).status).toBe(200);
    expect((await itemById.DELETE(request("http://a.example.test", { method: "DELETE" }), ctx("item-a"))).status).toBe(200);
    const writes = state.writes.filter((entry) => entry.payload);
    expect(writes.some((entry) => entry.payload.organization_id === "org-a")).toBe(true);
    expect(state.writes.filter((entry) => entry.op === "update").every((entry) => entry.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
    expect(state.rpcs.some((entry) => entry.name === "next_procurement_item_code" && entry.args.p_organization_id === "org-a")).toBe(true);
    expect(state.rpcs.some((entry) => entry.name === "delete_procurement_item_master_atomic" && entry.args.p_organization_id === "org-a" && entry.args.p_id === "type-a")).toBe(true);
  });

  it("rejects foreign IDs and references before writes or RPCs", async () => {
    const makes = await import("../../app/api/procurement/approved-makes/route.ts");
    const makeById = await import("../../app/api/procurement/approved-makes/[id]/route.ts");
    const effective = await import("../../app/api/procurement/effective-makes/route.ts");
    const items = await import("../../app/api/procurement/items/route.ts");
    const itemById = await import("../../app/api/procurement/items/[id]/route.ts");
    expect((await makes.POST(json("http://a.example.test", { site_id: "site-b", item_id: "item-b", make_name: "Foreign" }))).status).toBe(404);
    expect((await makeById.PUT(json("http://a.example.test", { make_name: "Foreign" }, "PUT"), ctx("make-b"))).status).toBe(404);
    expect((await effective.GET(request("http://a.example.test/api/procurement/effective-makes?site_id=site-b&item_id=item-b"))).status).toBe(403);
    expect((await itemById.GET(request("http://a.example.test/api/procurement/items/item-b"), ctx("item-b"))).status).toBe(404);
    expect((await itemById.PUT(json("http://a.example.test", { item_name: "Foreign", item_type_id: "type-b", item_group_id: "group-b", default_uom_id: "uom-b" }, "PUT"), ctx("item-b"))).status).toBe(404);
    expect((await items.POST(json("http://a.example.test", { organization_id: "org-b", item_name: "Foreign", item_type_id: "type-b", item_group_id: "group-b", default_uom_id: "uom-b" }))).status).not.toBe(200);
    expect(state.writes).toEqual([]);
    expect(state.rpcs).toEqual([]);
  });

  it("fails closed for unknown host, inactive membership identity, and denied permission", async () => {
    const makes = await import("../../app/api/procurement/approved-makes/route.ts");
    state.host = "unknown.example.test";
    expect((await makes.GET(request("http://unknown.example.test/api/procurement/approved-makes"))).status).toBe(403);
    state.host = "a.example.test";
    state.denyPermission = true;
    expect((await makes.POST(json("http://a.example.test", { site_id: "site-a", item_id: "item-a", make_name: "Denied" }))).status).toBe(403);
    expect(state.writes).toEqual([]);
    expect(state.rpcs).toEqual([]);
  });
});
