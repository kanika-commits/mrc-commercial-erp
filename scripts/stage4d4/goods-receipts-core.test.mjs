import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", writes: [], rpcs: [], permissionAllowed: true };
const user = { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } };
const rows = {
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }], organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active" }], organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active" }], profiles: [{ id: "user-a", email: user.email, status: "active" }], user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [], user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }, { id: "company-b", organization_id: "org-b", status: "active" }], sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: null, status: "active" }],
  procurement_purchase_orders: [{ id: "po-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", po_number: "PO-A", po_date: "2026-01-01", status: "approved", vendor_name_snapshot: "A Vendor", total_amount: 100, revision_family_id: null, revision_no: 0, superseded_by_revision_id: null, created_at: "2026-01-01", items: [{ id: "po-item-a", purchase_order_id: "po-a", revision_line_key: "line-a", quantity: 5, item_name_snapshot: "A Item", item_code_snapshot: "A-1", uom_snapshot: "EA" }] }, { id: "po-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", po_number: "PO-B", status: "approved", vendor_name_snapshot: "B Vendor", total_amount: 200, items: [{ id: "po-item-b", purchase_order_id: "po-b", revision_line_key: "line-b", quantity: 5, item_name_snapshot: "B Item", item_code_snapshot: "B-1", uom_snapshot: "EA" }] }],
  procurement_goods_receipts: [{ id: "grn-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", purchase_order_id: "po-a", grn_number: "GRN-A", grn_date: "2026-01-02", status: "draft", items: [{ id: "grn-item-a", organization_id: "org-a", grn_id: "grn-a", purchase_order_item_id: "po-item-a", received_quantity: 0, accepted_quantity: 0, rejected_quantity: 0, hold_quantity: 0 }], events: [], purchase_order: { status: "approved", commercial_snapshot: {} } }, { id: "grn-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", purchase_order_id: "po-b", grn_number: "GRN-B", status: "draft", items: [], events: [] }],
  procurement_goods_receipt_items: [{ id: "grn-item-a", organization_id: "org-a", grn_id: "grn-a", purchase_order_item_id: "po-item-a", received_quantity: 0, accepted_quantity: 0, rejected_quantity: 0, hold_quantity: 0 }, { id: "grn-item-b", organization_id: "org-b", grn_id: "grn-b", purchase_order_item_id: "po-item-b", received_quantity: 0, accepted_quantity: 0, rejected_quantity: 0, hold_quantity: 0 }], procurement_goods_receipt_events: [], procurement_goods_receipt_verified_values: [],
};
const clone = (v) => JSON.parse(JSON.stringify(v));
function query(table) {
  let data = clone(rows[table] || []);
  const q = { select() { return q; }, eq(k, v) { data = data.filter((r) => r?.[k] === v); return q; }, in(k, v) { data = data.filter((r) => v.includes(r?.[k])); return q; }, neq(k, v) { data = data.filter((r) => r?.[k] !== v); return q; }, not(k, op, v) { if (op === "is" && v === null) data = data.filter((r) => r?.[k] !== null && r?.[k] !== undefined); return q; }, order() { return q; }, limit() { return q; }, range() { return q; }, maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); }, single() { return Promise.resolve({ data: data[0] || null, error: data[0] ? null : new Error("not found") }); }, insert(value) { const inserted = (Array.isArray(value) ? value : [value]).map((row) => ({ id: row.id || `${table}-new`, ...row })); state.writes.push({ table, type: "insert", value: inserted }); data = inserted; return q; }, update(value) { state.writes.push({ table, type: "update", value }); return q; }, delete() { state.writes.push({ table, type: "delete" }); return q; }, then(resolve, reject) { return Promise.resolve({ data, error: null, count: data.length }).then(resolve, reject); } };
  return q;
}
const db = { from: (table) => query(table), rpc: vi.fn(async (name, args) => { state.rpcs.push({ name, args }); return { data: name.includes("number") ? "GRN/2026/00001" : { status: "finalized" }, error: null }; }) };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["super_admin"], permissions: [] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })), requireAnyPermission: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["super_admin"], permissions: [] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], isGlobalAccess: false })) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
const req = (url, options = {}) => new Request(`http://${state.host}${url}`, { ...options, headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json", ...(options.headers || {}) } });
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.writes.length = 0; state.rpcs.length = 0; state.permissionAllowed = true; });

describe("Stage 4G-6C Goods Receipt boundaries", () => {
  it("runs same-tenant collection GET and PO receipt-history GET", async () => {
    const collection = await import("../../app/api/procurement/goods-receipts/route.ts");
    const poHistory = await import("../../app/api/procurement/goods-receipts/purchase-orders/[id]/route.ts");
    const list = await collection.GET(req("/api/goods-receipts")); expect(list.status).toBe(200); expect(JSON.stringify(await list.json())).not.toContain("GRN-B");
    const history = await poHistory.GET(req("/api/goods-receipts/purchase-orders/po-a"), ctx("po-a")); expect(history.status).toBe(200); expect((await history.json()).purchase_order.id).toBe("po-a");
  });

  it("runs same-tenant collection POST, detail GET/PUT, and finalize POST", async () => {
    const collection = await import("../../app/api/procurement/goods-receipts/route.ts");
    const detail = await import("../../app/api/procurement/goods-receipts/[id]/route.ts");
    const savedReceipts = clone(rows.procurement_goods_receipts); rows.procurement_goods_receipts = rows.procurement_goods_receipts.filter((row) => row.id !== "grn-a"); const created = await collection.POST(req("/api/goods-receipts", { method: "POST", body: JSON.stringify({ purchase_order_id: "po-a", grn_date: "2026-01-03", items: [{ purchase_order_item_id: "po-item-a", accepted_quantity: 1, received_quantity: 1 }] }) })); rows.procurement_goods_receipts = savedReceipts; expect(created.status).toBe(201);
    expect((await detail.GET(req("/api/goods-receipts/grn-a"), ctx("grn-a"))).status).toBe(200);
    expect((await detail.PUT(req("/api/goods-receipts/grn-a", { method: "PUT", body: JSON.stringify({ received_date: "2026-01-03", received_by: "A", items: [{ id: "grn-item-a", accepted_quantity: 1 }] }) }), ctx("grn-a"))).status).toBe(200);
    expect((await detail.POST(req("/api/goods-receipts/grn-a", { method: "POST" }), ctx("grn-a"))).status).toBe(200);
    expect(state.rpcs.some((x) => x.name === "next_procurement_goods_receipt_number" && x.args.p_organization_id === "org-a")).toBe(true);
    expect(state.rpcs.some((x) => x.name === "finalize_procurement_goods_receipt_atomic" && x.args.p_actor.organization_id === "org-a")).toBe(true);
    const itemWrite = state.writes.find((x) => x.table === "procurement_goods_receipt_items"); expect(itemWrite.value[0].organization_id).toBe("org-a");
    const eventWrite = state.writes.find((x) => x.table === "procurement_goods_receipt_events"); expect(eventWrite.value[0].organization_id).toBe("org-a");
  });

  it("rejects foreign receipt and PO IDs before writes or RPCs", async () => {
    const collection = await import("../../app/api/procurement/goods-receipts/route.ts"); const detail = await import("../../app/api/procurement/goods-receipts/[id]/route.ts"); const poHistory = await import("../../app/api/procurement/goods-receipts/purchase-orders/[id]/route.ts");
    expect((await detail.GET(req("/api/goods-receipts/grn-b"), ctx("grn-b"))).status).toBe(404);
    expect((await poHistory.GET(req("/api/goods-receipts/purchase-orders/po-b"), ctx("po-b"))).status).toBe(404);
    expect((await collection.POST(req("/api/goods-receipts", { method: "POST", body: JSON.stringify({ purchase_order_id: "po-b", items: [] }) }))).status).toBe(400);
    expect(state.writes).toHaveLength(0); expect(state.rpcs).toHaveLength(0);
  });

  it("fails closed for unknown host, inactive membership, and missing permission", async () => {
    const route = await import("../../app/api/procurement/goods-receipts/route.ts"); state.host = "unknown.example.test"; expect((await route.GET(req("/api"))).status).toBe(403);
    state.host = "a.example.test"; rows.organization_memberships[0].membership_status = "inactive"; expect((await route.GET(req("/api"))).status).toBe(403); rows.organization_memberships[0].membership_status = "active";
    state.permissionAllowed = false; expect((await route.GET(req("/api"))).status).toBe(403); expect(state.writes).toHaveLength(0);
  });
});
