import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", writes: [], rpcs: [], storage: [], platformOwner: false };
const rows = {
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" }, { hostname: "b.example.test", organization_id: "org-b", status: "active", slug: "b" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  profiles: [{ id: "user-a", email: "a@example.test", full_name: "A User", status: "active" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [
    { role_id: "role-a", module_code: "procurement_purchase_orders", action_code: "view", allowed: true },
    { role_id: "role-a", module_code: "procurement_purchase_orders", action_code: "add", allowed: true },
    { role_id: "role-a", module_code: "procurement_purchase_orders", action_code: "edit", allowed: true },
    { role_id: "role-a", module_code: "procurement_purchase_orders", action_code: "delete", allowed: true },
    { role_id: "role-a", module_code: "procurement_purchase_orders", action_code: "approve", allowed: true },
    { role_id: "role-a", module_code: "procurement_purchase_orders", action_code: "issue", allowed: true },
    { role_id: "role-a", module_code: "procurement_purchase_orders", action_code: "reject", allowed: true },
  ],
  user_permissions: [], organization_modules: [], labour_site_configurations: [], labour_organization_configurations: [], hr_employees: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Co", company_code: "A", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "B Co", company_code: "B", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site", site_code: "AS", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: null, site_name: "B Site", site_code: "BS", status: "active" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "A Vendor", address: "A Address", pan: "ABCDE1234F", gstin: "22AAAAA0000A1Z5", status: "active", is_deleted: false }, { id: "vendor-b", organization_id: "org-b", vendor_name: "B Vendor", address: "B Address", status: "active", is_deleted: false }],
  vendor_contacts: [], vendor_gstins: [], procurement_items: [], purchase_requisitions: [], work_orders: [], work_order_vendors: [],
  procurement_purchase_order_documents: [], procurement_purchase_order_events: [], procurement_purchase_order_items: [], deleted_records_audit: [],
  procurement_purchase_orders: [{ id: "po-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", vendor_id: "vendor-a", po_number: "PO-A", status: "draft", revision_no: 0, revision_family_id: null, source_type: "direct", items: [{ id: "item-a", quantity: 1, unit_rate: 10 }], total_amount: 10 }],
};

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let data = clone(rows[table] || []);
  const q = {
    select() { return q; },
    eq(key, value) { data = data.filter((row) => row?.[key] === value); return q; },
    neq(key, value) { data = data.filter((row) => row?.[key] !== value); return q; },
    in(key, values) { data = data.filter((row) => values.includes(row?.[key])); return q; },
    or() { return q; }, not() { return q; }, gte() { return q; }, lte() { return q; },
    order() { return q; }, limit() { return q; }, range() { return q; },
    insert(value) { const values = Array.isArray(value) ? value : [value]; state.writes.push({ table, op: "insert", values }); data = values; return q; },
    update(value) { state.writes.push({ table, op: "update", value }); return q; },
    delete() { state.writes.push({ table, op: "delete" }); return q; },
    maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
    single() { return Promise.resolve({ data: data[0] || { id: "audit-a" }, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data, error: null, count: data.length }).then(resolve, reject); },
  };
  return q;
}
const db = {
  from: query,
  rpc: vi.fn(async (name, args) => { state.rpcs.push({ name, args }); return { data: name.includes("create") ? { purchase_order_id: "po-new" } : { ok: true, deleted: true, documents: [], audit_id: null }, error: null }; }),
  storage: { from: (bucket) => ({ createSignedUrl: async (key) => ({ data: { signedUrl: `signed://${bucket}/${key}` }, error: null }), remove: async (keys) => { state.storage.push({ bucket, keys }); return { error: null }; } }) },
};
const user = { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  requirePermission: vi.fn(async () => ({ user, roleCodes: state.platformOwner ? ["platform_owner"] : ["super_admin"], permissions: [{ module_code: "procurement_purchase_orders", action_code: "view", allowed: true }, { module_code: "procurement_purchase_orders", action_code: "add", allowed: true }, { module_code: "procurement_purchase_orders", action_code: "edit", allowed: true }, { module_code: "procurement_purchase_orders", action_code: "delete", allowed: true }, { module_code: "procurement_purchase_orders", action_code: "approve", allowed: true }, { module_code: "procurement_purchase_orders", action_code: "issue", allowed: true }, { module_code: "procurement_purchase_orders", action_code: "reject", allowed: true }] })),
  requireAnyPermission: vi.fn(async () => ({ user, roleCodes: state.platformOwner ? ["platform_owner"] : ["super_admin"], permissions: [{ module_code: "procurement_purchase_orders", action_code: "view", allowed: true }, { module_code: "procurement_purchase_orders", action_code: "edit", allowed: true }, { module_code: "procurement_purchase_orders", action_code: "approve", allowed: true }, { module_code: "procurement_purchase_orders", action_code: "issue", allowed: true }] })),
}));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], isGlobalAccess: false })) }));
vi.mock("@/lib/serverNotificationRecipients", () => ({ insertNotificationOnce: vi.fn(async () => {}), resolveNotificationRecipients: vi.fn(async () => []) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon"; process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
process.env.PRIVATE_STORAGE_PROVIDER = "supabase";
const req = (url, opts = {}) => { const { headers: extra, ...rest } = opts; return new Request(`http://${state.host}${url}`, { ...rest, headers: { host: state.host, authorization: "Bearer synthetic", ...extra } }); };
const ctx = (id) => ({ params: Promise.resolve({ id }) });
const validCreate = { company_id: "company-a", site_id: "site-a", vendor_id: "vendor-a", items: [{ item_name: "Item", quantity: 1, unit_rate: 10 }], key_terms: [{ terms: "one" }, { terms: "two" }, { terms: "three" }, { terms: "four" }] };

beforeEach(() => { state.host = "a.example.test"; state.writes = []; state.rpcs = []; state.storage = []; state.platformOwner = false; rows.procurement_purchase_orders[0].status = "draft"; });

describe("Stage 4G-4B Purchase Order boundaries", () => {
  it("GET collection and detail return only the hostname tenant and permit a legacy-mismatched site", async () => {
    const collection = await import("../../app/api/procurement/purchase-orders/route.ts");
    const detail = await import("../../app/api/procurement/purchase-orders/[id]/route.ts");
    const list = await collection.GET(req("/api/procurement/purchase-orders"));
    const one = await detail.GET(req("/api/procurement/purchase-orders/po-a"), ctx("po-a"));
    expect(list.status).toBe(200); expect((await list.json()).purchase_orders.map((x) => x.id)).toEqual(["po-a"]);
    expect(one.status, await one.clone().text()).toBe(200); expect((await one.json()).purchase_order.organization_id).toBe("org-a");
    expect(state.host).toBe("a.example.test");
  });
  it("POST uses the verified organization and accepts an organization-level legacy-mismatched site", async () => {
    const collection = await import("../../app/api/procurement/purchase-orders/route.ts");
    const response = await collection.POST(req("/api/procurement/purchase-orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(validCreate) }));
    expect(response.status).toBe(201);
    expect(state.rpcs.at(-1).name).toBe("create_procurement_purchase_order_draft_atomic");
    expect(state.rpcs.at(-1).args.p_organization_id).toBe("org-a");
    expect(state.rpcs.at(-1).args.p_site_id).toBe("site-a");
    rows.sites[0].company_id = null;
    const nullCompanySite = await collection.POST(req("/api/procurement/purchase-orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(validCreate) }));
    expect(nullCompanySite.status).toBe(201);
  });
  it("PUT and workflow POST use the verified organization and parent PO", async () => {
    const detail = await import("../../app/api/procurement/purchase-orders/[id]/route.ts");
    const put = await detail.PUT(req("/api/procurement/purchase-orders/po-a", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ commercial: { purpose: "General Purchase" } }) }), ctx("po-a"));
    const post = await detail.POST(req("/api/procurement/purchase-orders/po-a", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit" }) }), ctx("po-a"));
    expect(put.status, await put.clone().text()).toBe(200); expect(post.status, await post.clone().text()).toBe(200);
    expect(state.rpcs.some((x) => x.name.includes("update_procurement_purchase_order") && x.args.p_organization_id === "org-a")).toBe(true);
    expect(state.rpcs.some((x) => x.name === "transition_procurement_purchase_order_atomic" && x.args.p_organization_id === "org-a" && x.args.p_purchase_order_id === "po-a")).toBe(true);
  });
  it("DELETE removes only the tenant-owned draft and records organization-scoped deletion", async () => {
    const detail = await import("../../app/api/procurement/purchase-orders/[id]/route.ts");
    const response = await detail.DELETE(req("/api/procurement/purchase-orders/po-a", { method: "DELETE", headers: { "content-type": "application/json" }, body: "{}" }), ctx("po-a"));
    expect(response.status, await response.clone().text()).toBe(200);
    expect(state.writes.some((x) => x.table === "procurement_purchase_orders" && x.op === "delete")).toBe(true);
    expect(state.writes.some((x) => x.table === "deleted_records_audit" && x.values[0].organization_id === "org-a")).toBe(true);
  });
  it("rejects unknown host and foreign IDs before RPCs or writes", async () => {
    const collection = await import("../../app/api/procurement/purchase-orders/route.ts"); const detail = await import("../../app/api/procurement/purchase-orders/[id]/route.ts");
    state.host = "unknown.example.test";
    expect((await collection.GET(req("/api/procurement/purchase-orders"))).status).toBe(403);
    expect((await collection.POST(req("/api/procurement/purchase-orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(validCreate) }))).status).toBe(403);
    rows.procurement_purchase_orders.push({ id: "po-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", vendor_id: "vendor-b", status: "draft" }); state.host = "a.example.test";
    const foreign = await detail.GET(req("/api/procurement/purchase-orders/po-b"), ctx("po-b")); expect(foreign.status, await foreign.clone().text()).toBe(404);
    expect(state.rpcs).toHaveLength(0); expect(state.writes).toHaveLength(0);
  });
  it("rejects foreign company, site, and vendor references before the create RPC", async () => {
    const collection = await import("../../app/api/procurement/purchase-orders/route.ts");
    const foreignCompany = await collection.POST(req("/api/procurement/purchase-orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...validCreate, company_id: "company-b", site_id: "site-b" }) }));
    const foreignVendor = await collection.POST(req("/api/procurement/purchase-orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...validCreate, vendor_id: "vendor-b" }) }));
    expect(foreignCompany.status).toBe(403); expect(foreignVendor.status).toBe(400); expect(state.rpcs).toHaveLength(0); expect(state.writes).toHaveLength(0);
  });
  it("fails closed before the unavailable hard-delete RPC or storage cleanup", async () => {
    const detail = await import("../../app/api/procurement/purchase-orders/[id]/route.ts");
    state.platformOwner = true; rows.procurement_purchase_orders[0].status = "approved";
    const response = await detail.DELETE(req("/api/procurement/purchase-orders/po-a", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "hard_delete", confirmation: "DELETE", deletion_reason: "synthetic test", test_data_attestation: true }) }), ctx("po-a"));
    expect(response.status, await response.clone().text()).toBe(503);
    expect(state.rpcs).toHaveLength(0); expect(state.storage).toHaveLength(0); expect(state.writes).toHaveLength(0);
  });
});
