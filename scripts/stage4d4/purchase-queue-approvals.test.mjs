import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", permissionAllowed: true, queries: [] };
const user = { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } };
const rows = {
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }], organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active" }], organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active" }], profiles: [{ id: "user-a", email: user.email, status: "active" }], user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [], user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  purchase_requisitions: [{ id: "req-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", procurement_flow: "billing_engineer", status: "pending_approval", requisition_number: "PR-A", requested_by_name: "A User", items: [{ line_key: "line-a", item_name_snapshot: "A Item", item_code_snapshot: "A-1", quantity: 5, sort_order: 1 }] }, { id: "req-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", procurement_flow: "billing_engineer", status: "pending_approval", requisition_number: "PR-B", requested_by_name: "B User", items: [{ line_key: "line-b", item_name_snapshot: "B Item", item_code_snapshot: "B-1", quantity: 5, sort_order: 1 }] }],
  purchase_requisition_line_approval_state: [{ requisition_id: "req-a", requisition_item_line_key: "line-a", approval_status: "approved", current_approval_layer: null }, { requisition_id: "req-b", requisition_item_line_key: "line-b", approval_status: "approved", current_approval_layer: null }],
  procurement_purchase_order_items: [{ source_requisition_id: "req-a", source_requisition_line_key: "line-a", quantity: 1, purchase_order: { organization_id: "org-a", status: "draft" } }, { source_requisition_id: "req-b", source_requisition_line_key: "line-b", quantity: 1, purchase_order: { organization_id: "org-b", status: "draft" } }],
  procurement_purchase_orders: [{ id: "po-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", po_number: "PO-A", status: "pending_approval", total_amount: 100, vendor_name_snapshot: "A Vendor", previous_revision_id: "po-a-old" }, { id: "po-a-old", organization_id: "org-a", company_id: "company-a", site_id: "site-a", po_number: "PO-A-OLD", status: "approved" }, { id: "po-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", po_number: "PO-B", status: "pending_approval", total_amount: 200, vendor_name_snapshot: "B Vendor", previous_revision_id: null }],
  procurement_purchase_order_events: [{ purchase_order_id: "po-a", event_type: "submitted_for_approval", actor_name: "A User", created_at: "2026-01-01" }, { purchase_order_id: "po-b", event_type: "submitted_for_approval", actor_name: "B User", created_at: "2026-01-01" }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "WO-A", approval_status: "pending" }, { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", wo_number: "WO-B", approval_status: "pending" }],
  ra_bills: [{ id: "bill-a", organization_id: "org-a", work_order_id: "wo-a", vendor_id: "vendor-a", ra_number: "RA-A", approval_status: "pending" }, { id: "bill-b", organization_id: "org-b", work_order_id: "wo-b", vendor_id: "vendor-b", ra_number: "RA-B", approval_status: "pending" }],
  debit_notes: [{ id: "debit-a", organization_id: "org-a", work_order_id: "wo-a", vendor_id: "vendor-a", debit_note_number: "DN-A", approval_status: "pending" }, { id: "debit-b", organization_id: "org-b", work_order_id: "wo-b", vendor_id: "vendor-b", debit_note_number: "DN-B", approval_status: "pending" }],
  credit_notes: [{ id: "credit-a", organization_id: "org-a", work_order_id: "wo-a", vendor_id: "vendor-a", credit_note_number: "CN-A", approval_status: "pending" }, { id: "credit-b", organization_id: "org-b", work_order_id: "wo-b", vendor_id: "vendor-b", credit_note_number: "CN-B", approval_status: "pending" }],
  vendors: [{ id: "vendor-a", vendor_name: "Vendor A" }, { id: "vendor-b", vendor_name: "Vendor B" }],
  sites: [{ id: "site-a", site_name: "Site A" }, { id: "site-b", site_name: "Site B" }],
  companies: [{ id: "company-a", company_name: "Company A" }, { id: "company-b", company_name: "Company B" }],
};
const clone = (v) => JSON.parse(JSON.stringify(v));
const valueAt = (row, key) => key.split(".").reduce((value, part) => value?.[part], row);
function query(table) {
  let data = clone(rows[table] || []); state.queries.push({ table, filters: [] }); const trace = state.queries.at(-1);
  const q = { select() { return q; }, eq(k, v) { trace.filters.push([k, v]); data = data.filter((r) => valueAt(r, k) === v); return q; }, ilike(k, v) { trace.filters.push([k, v]); const needle = String(v).replace(/%/g, "").toLowerCase(); data = data.filter((r) => String(valueAt(r, k) || "").toLowerCase().includes(needle)); return q; }, in(k, v) { trace.filters.push([k, v]); data = data.filter((r) => v.includes(valueAt(r, k))); return q; }, neq(k, v) { trace.filters.push([k, v]); data = data.filter((r) => valueAt(r, k) !== v); return q; }, order() { return q; }, range() { return q; }, maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); }, then(resolve, reject) { return Promise.resolve({ data, error: null, count: data.length }).then(resolve, reject); } };
  return q;
}
const db = { from: (table) => query(table), rpc: vi.fn() };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ loadPermissionContext: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["platform_owner"], permissions: [] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })), requirePermission: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["super_admin"], permissions: [] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })), requireAnyPermission: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["super_admin"], permissions: [{ module_code: "ra_approval", action_code: "view", allowed: true }, { module_code: "credit_notes", action_code: "view", allowed: true }, { module_code: "wo_approval", action_code: "view", allowed: true }] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })), hasServerPermission: vi.fn(() => true) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], isGlobalAccess: false })) }));
vi.mock("@/lib/serverDeleteAudit", () => ({ insertDeleteAudit: vi.fn(async () => undefined) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
const req = (url) => new Request(`http://${state.host}${url}`, { headers: { host: state.host, authorization: "Bearer synthetic" } });
beforeEach(() => { state.host = "a.example.test"; state.permissionAllowed = true; state.queries.length = 0; });

describe("Stage 4G-6B purchase queue and PO approval boundaries", () => {
  it("returns only same-tenant Purchase Queue rows and filters child PO items by organization", async () => {
    const route = await import("../../app/api/procurement/purchase-queue/route.ts");
    const response = await route.GET(req("/api/procurement/purchase-queue")); expect(response.status).toBe(200);
    const body = await response.json(); expect(body.requisitions.map((x) => x.id)).toEqual(["req-a"]); expect(JSON.stringify(body)).not.toContain("req-b");
    const itemQuery = state.queries.find((x) => x.table === "procurement_purchase_order_items"); expect(itemQuery.filters).toContainEqual(["purchase_order.organization_id", "org-a"]);
  });

  it("returns only same-tenant pending PO approvals and scopes previous revisions", async () => {
    const route = await import("../../app/api/procurement/purchase-order-approvals/route.ts");
    const response = await route.GET(req("/api/procurement/purchase-order-approvals")); expect(response.status).toBe(200);
    const body = await response.json(); expect(body.purchase_orders.map((x) => x.id)).toEqual(["po-a"]); expect(JSON.stringify(body)).not.toContain("PO-B"); expect(body.purchase_orders[0].previous.id).toBe("po-a-old");
  });

  it("returns only Organization A commercial and Work Order approvals", async () => {
    const commercial = await import("../../app/api/approvals/route.ts");
    const workOrders = await import("../../app/api/approvals/work-orders/route.ts");
    const commercialResponse = await commercial.GET(req("/api/approvals"));
    const commercialBody = await commercialResponse.json();
    expect(commercialResponse.status).toBe(200);
    expect(commercialBody.bills.map((row) => row.id)).toEqual(["bill-a"]);
    expect(commercialBody.debitNotes.map((row) => row.id)).toEqual(["debit-a"]);
    expect(commercialBody.creditNotes.map((row) => row.id)).toEqual(["credit-a"]);
    expect(JSON.stringify(commercialBody)).not.toContain("bill-b");
    const workOrderResponse = await workOrders.GET(req("/api/approvals/work-orders"));
    const workOrderBody = await workOrderResponse.json();
    expect(workOrderResponse.status).toBe(200);
    expect(workOrderBody.workOrders.map((row) => row.id)).toEqual(["wo-a"]);
    expect(JSON.stringify(workOrderBody)).not.toContain("WO-B");
  });

  it("fails closed for unknown host, inactive membership, and permission failure without RPCs", async () => {
    const queue = await import("../../app/api/procurement/purchase-queue/route.ts");
    state.host = "unknown.example.test"; expect((await queue.GET(req("/api"))).status).toBe(403);
    state.host = "a.example.test"; rows.organization_memberships[0].membership_status = "inactive"; expect((await queue.GET(req("/api"))).status).toBe(403); rows.organization_memberships[0].membership_status = "active";
    state.permissionAllowed = false; expect((await queue.GET(req("/api"))).status).toBe(403); expect(db.rpc).not.toHaveBeenCalled();
  });
  it("scopes Platform Owner approval deletion to the hostname organization before the RPC", async () => {
    process.env.VERCEL_ENV = "production";
    rows.ra_bills = [];
    rows.debit_notes = [];
    rows.work_orders = [
      { id: "wo-a", organization_id: "org-a", wo_number: "WO-A", approval_status: "pending" },
      { id: "wo-b", organization_id: "org-b", wo_number: "WO-B", approval_status: "pending" },
    ];
    db.rpc.mockResolvedValue({ data: { id: "wo-a" }, error: null });
    const route = await import("../../app/api/approvals/work-orders/[id]/route.ts");
    const own = await route.DELETE(req("/api/approvals/work-orders/wo-a"), { params: Promise.resolve({ id: "wo-a" }) });
    expect(own.status, await own.clone().text()).toBe(200);
    expect(db.rpc).toHaveBeenCalledWith("delete_work_order_atomic", { p_work_order_id: "wo-a" });
    db.rpc.mockClear();
    const foreign = await route.DELETE(req("/api/approvals/work-orders/wo-b"), { params: Promise.resolve({ id: "wo-b" }) });
    expect(foreign.status).toBe(404);
    expect(db.rpc).not.toHaveBeenCalled();
    state.host = "unknown.example.test";
    const unknown = await route.DELETE(req("/api/approvals/work-orders/wo-a"), { params: Promise.resolve({ id: "wo-a" }) });
    expect(unknown.status).toBe(403);
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
