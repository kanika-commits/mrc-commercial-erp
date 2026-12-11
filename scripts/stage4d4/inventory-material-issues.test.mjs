import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", rpcs: [], writes: [], permissionAllowed: true };
const user = { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } };
const rows = {
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }], organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active" }], organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active" }], profiles: [{ id: "user-a", email: user.email, status: "active" }], user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [], user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }, { id: "company-b", organization_id: "org-b", status: "active" }], sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: null, status: "active" }],
  procurement_inventory_balances: [{ id: "balance-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", quantity_on_hand: 10, total_received: 10, total_issued: 0, item_name_snapshot: "A Steel", item_code_snapshot: "A-1", stock_identity_key: "stock-a", material_item_id: "item-a", uom_snapshot: "EA" }, { id: "balance-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", quantity_on_hand: 20, total_received: 20, total_issued: 0, item_name_snapshot: "B Steel", item_code_snapshot: "B-1", stock_identity_key: "stock-b", material_item_id: "item-b", uom_snapshot: "EA" }],
  procurement_inventory_movements: [{ id: "movement-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", inventory_balance_id: "balance-a", source_type: "material_issue", source_id: "issue-a", movement_date: "2026-01-01", quantity_in: 0, quantity_out: 1 }, { id: "movement-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", inventory_balance_id: "balance-b", source_type: "material_issue", source_id: "issue-b", movement_date: "2026-01-01", quantity_in: 0, quantity_out: 1 }],
  procurement_material_issues: [{ id: "issue-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", issue_number: "MI-A", status: "draft", issued_to: "A", purpose: "A purpose" }, { id: "issue-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", issue_number: "MI-B", status: "draft", issued_to: "B", purpose: "B purpose" }],
  procurement_material_issue_items: [{ id: "issue-item-a", material_issue_id: "issue-a", inventory_balance_id: "balance-a", issue_quantity: 1 }], procurement_material_issue_events: [], procurement_goods_receipts: [{ id: "receipt-a", organization_id: "org-a", grn_number: "GRN-A", purchase_order_id: "po-a" }],
};
const clone = (v) => JSON.parse(JSON.stringify(v));
function query(table) {
  let data = clone(rows[table] || []);
  const q = {
    select() { return q; },
    eq(k, v) { data = data.filter((r) => r?.[k] === v); return q; },
    in(k, v) { data = data.filter((r) => v.includes(r?.[k])); return q; },
    neq(k, v) { data = data.filter((r) => r?.[k] !== v); return q; },
    gt(k, v) { data = data.filter((r) => Number(r?.[k]) > Number(v)); return q; },
    or() { return q; },
    order() { return q; }, range() { return q; }, limit() { return q; },
    maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
    single() { return Promise.resolve({ data: data[0] || null, error: data[0] ? null : new Error("not found") }); },
    insert(value) { const inserted = Array.isArray(value) ? value : [value]; state.writes.push({ table, type: "insert", value }); data = inserted.map((row) => ({ id: row.id || `${table}-new`, ...row })); return q; },
    update(value) { state.writes.push({ table, type: "update", value }); return q; },
    delete() { state.writes.push({ table, type: "delete" }); return q; },
    then(resolve, reject) { return Promise.resolve({ data, error: null, count: data.length }).then(resolve, reject); },
  };
  return q;
}
const db = { from: (table) => query(table), rpc: vi.fn(async (name, args) => { state.rpcs.push({ name, args }); return { data: "MI/2026/00001", error: null }; }) };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["super_admin"], permissions: [] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })), requireAnyPermission: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["super_admin"], permissions: [] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })), hasServerPermission: vi.fn(() => true) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], isGlobalAccess: false })) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
const req = (url, options = {}) => new Request(`http://${state.host}${url}`, { ...options, headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json", ...(options.headers || {}) } });
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.rpcs.length = 0; state.writes.length = 0; state.permissionAllowed = true; });

describe("Stage 4G-6A inventory and Material Issue boundaries", () => {
  it("runs same-tenant Inventory GET, detail GET, Material Issue GET, POST, and PUT", async () => {
    const inventory = await import("../../app/api/procurement/inventory/route.ts");
    const detail = await import("../../app/api/procurement/inventory/[id]/route.ts");
    const issues = await import("../../app/api/procurement/material-issues/[id]/route.ts");
    expect((await inventory.GET(req("/api/inventory"))).status).toBe(200);
    expect((await detail.GET(req("/api/inventory/balance-a"), ctx("balance-a"))).status).toBe(200);
    expect((await issues.GET(req("/api/material-issues/issue-a"), ctx("issue-a"))).status).toBe(200);
    expect((await issues.POST(req("/api/material-issues/issue-a", { method: "POST" }), ctx("issue-a"))).status).toBe(200);
    const update = await issues.PUT(req("/api/material-issues/issue-a", { method: "PUT", body: JSON.stringify({ issued_to: "A updated", purpose: "A purpose", items: [{ balance_id: "balance-a", issue_quantity: 1 }] }) }), ctx("issue-a"));
    expect(update.status).toBe(200);
    expect(state.rpcs.some((x) => x.name === "finalize_procurement_material_issue_atomic" && x.args.p_actor.organization_id === "org-a")).toBe(true);
    expect(state.writes.some((x) => x.table === "procurement_material_issue_items")).toBe(true);
  });

  it("runs same-tenant Material Issue creation and carries the verified organization", async () => {
    const inventory = await import("../../app/api/procurement/inventory/route.ts");
    const response = await inventory.POST(req("/api/inventory", { method: "POST", body: JSON.stringify({ company_id: "company-a", site_id: "site-a", issued_to: "A User", purpose: "A issue", items: [{ balance_id: "balance-a", issue_quantity: 2 }], finalize: true }) }));
    expect(response.status).toBe(201);
    const issueWrite = state.writes.find((x) => x.table === "procurement_material_issues"); expect(issueWrite.value.organization_id).toBe("org-a");
    const itemWrite = state.writes.find((x) => x.table === "procurement_material_issue_items"); expect(itemWrite.value[0].organization_id).toBe("org-a");
    const eventWrite = state.writes.find((x) => x.table === "procurement_material_issue_events"); expect(eventWrite.value.organization_id).toBe("org-a");
    expect(state.rpcs.some((x) => x.name === "next_procurement_material_issue_number" && x.args.p_organization_id === "org-a")).toBe(true);
  });

  it("rejects foreign balance, issue, and movement substitutions before writes or RPCs", async () => {
    const inventory = await import("../../app/api/procurement/inventory/route.ts");
    const detail = await import("../../app/api/procurement/inventory/[id]/route.ts");
    const issues = await import("../../app/api/procurement/material-issues/[id]/route.ts");
    expect((await detail.GET(req("/api/inventory/balance-b"), ctx("balance-b"))).status).toBe(404);
    expect((await issues.GET(req("/api/material-issues/issue-b"), ctx("issue-b"))).status).toBe(404);
    const post = await inventory.POST(req("/api/inventory", { method: "POST", body: JSON.stringify({ company_id: "company-a", site_id: "site-a", issued_to: "A", purpose: "bad", items: [{ balance_id: "balance-b", issue_quantity: 1 }] }) })); expect(post.status).toBe(403);
    expect(state.writes).toHaveLength(0); expect(state.rpcs).toHaveLength(0);
  });

  it("fails closed for unknown host, inactive membership, and missing permission", async () => {
    const inventory = await import("../../app/api/procurement/inventory/route.ts");
    state.host = "unknown.example.test"; expect((await inventory.GET(req("/api/inventory"))).status).toBe(403);
    state.host = "a.example.test"; rows.organization_memberships[0].membership_status = "inactive"; expect((await inventory.GET(req("/api/inventory"))).status).toBe(403); rows.organization_memberships[0].membership_status = "active";
    state.permissionAllowed = false; expect((await inventory.GET(req("/api/inventory"))).status).toBe(403); expect(state.writes).toHaveLength(0);
  });
});
