import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

const state = { host: "a.example.test", writes: [], rpcs: [], permissionAllowed: true };
const user = { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } };
const rows = {
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" }], organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  profiles: [{ id: "user-a", email: user.email, status: "active" }], user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Co", company_code: "A", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "B Co", company_code: "B", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: null, site_name: "A Site", site_code: "A-S", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: null, status: "active" }],
  procurement_items: [{ id: "item-a", organization_id: "org-a", item_code: "A-1", item_name: "A Item", default_uom_id: "uom-a", status: "active" }, { id: "item-b", organization_id: "org-b", item_code: "B-1", item_name: "B Item", default_uom_id: "uom-b", status: "active" }],
  procurement_uoms: [{ id: "uom-a", organization_id: "org-a", uom_code: "EA", uom_name: "Each", status: "active" }, { id: "uom-b", organization_id: "org-b", uom_code: "EA", uom_name: "Each", status: "active" }],
  purchase_requisitions: [{ id: "req-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", requisition_number: "PR-A-001", status: "draft", approval_status: "draft", procurement_flow: "billing_engineer", items: [{ line_key: "line-a", item_name_snapshot: "A Item", sort_order: 1 }], events: [], approval_steps: [] }, { id: "req-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", requisition_number: "PR-B-001", status: "draft", approval_status: "draft", items: [], events: [], approval_steps: [] }],
  purchase_requisition_items: [{ requisition_id: "req-a", line_key: "line-a", sort_order: 1, item_name_snapshot: "A Item" }], purchase_requisition_item_approved_makes: [], purchase_requisition_line_approval_state: [], purchase_requisition_line_approval_steps: [], purchase_requisition_approval_steps: [], procurement_rfqs: [], procurement_rfq_items: []
};
const clone = (v) => JSON.parse(JSON.stringify(v));
function relation(table, row, selection) {
  if (!row) return null;
  const out = clone(row);
  if (table === "purchase_requisitions" && selection.includes("company:")) {
    out.company = clone(rows.companies.find((x) => x.id === row.company_id) || null); out.site = clone(rows.sites.find((x) => x.id === row.site_id) || null);
    out.items = clone(rows.purchase_requisition_items.filter((x) => x.requisition_id === row.id)); out.events = []; out.approval_steps = [];
  }
  return out;
}
function query(table) {
  let data = clone(rows[table] || []); let selection = "";
  const q = {
    select(value) { selection = value || selection; return q; },
    eq(key, value) { data = data.filter((r) => r?.[key] === value); return q; },
    in(key, values) { data = data.filter((r) => values.includes(r?.[key])); return q; },
    neq(key, value) { data = data.filter((r) => r?.[key] !== value); return q; },
    not() { return q; }, order() { return q; }, limit() { return q; }, range() { return q; },
    update(value) { state.writes.push({ table, op: "update", value: clone(value), filters: clone(data) }); return q; },
    insert(value) { state.writes.push({ table, op: "insert", value: clone(value) }); data = Array.isArray(value) ? value : [value]; return q; },
    delete() { state.writes.push({ table, op: "delete" }); return q; },
    maybeSingle() { return Promise.resolve({ data: relation(table, data[0], selection), error: null }); },
    single() { return Promise.resolve({ data: relation(table, data[0] || {}, selection), error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: data.map((row) => relation(table, row, selection)), error: null, count: data.length }).then(resolve, reject); }
  };
  return q;
}
const db = { from: (table) => query(table), rpc: vi.fn(async (name, args) => { state.rpcs.push({ name, args }); return { data: name.startsWith("create_") ? { id: "req-new", requisition_number: "PR-A-002" } : null, error: null }; }) };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["super_admin"], permissions: [] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })), requireAnyPermission: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [] })) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], isGlobalAccess: false })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
const req = (url, options = {}) => { const { headers: extra, ...rest } = options; return new Request(`http://${state.host}${url}`, { ...rest, headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json", ...extra } }); };
const params = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.writes = []; state.rpcs = []; state.permissionAllowed = true; });

describe("Stage 4G-5A core requisition tenant boundaries", () => {
  it("uses the same organization/site validator for draft reads and edits", () => {
    const source = fs.readFileSync("app/api/procurement/requisitions/[id]/route.ts", "utf8");
    expect(source).toContain("validateOrganizationSiteAccess(admin, auth, data.company_id, data.site_id)");
    expect(source).not.toContain("applyCompanySiteAccess(query, auth)");
  });
  it("invokes all five handlers for same-tenant data and preserves organization-level sites", async () => {
    const collection = await import("../../app/api/procurement/requisitions/route.ts");
    const item = await import("../../app/api/procurement/requisitions/[id]/route.ts");
    const body = { company_id: "company-a", site_id: "site-a", purpose: "Synthetic A requirement", items: [{ item_id: "item-a", uom_id: "uom-a", quantity: 2 }] };
    expect((await collection.GET(req("/x"))).status).toBe(200);
    expect((await collection.POST(req("/x", { method: "POST", body: JSON.stringify(body) }))).status).toBe(200);
    const ownGet = await item.GET(req("/x"), params("req-a")); expect(ownGet.status, await ownGet.clone().text()).toBe(200);
    expect((await item.PUT(req("/x", { method: "PUT", body: JSON.stringify(body) }), params("req-a"))).status).toBe(200);
    expect((await item.DELETE(req("/x", { method: "DELETE", body: JSON.stringify({ reason: "Synthetic deletion reason" }) }), params("req-a"))).status).toBe(200);
    expect(state.rpcs.some((x) => x.name === "create_purchase_requisition_atomic" && x.args.p_header.organization_id === "org-a")).toBe(true);
    expect(state.rpcs.some((x) => x.args?.p_organization_id === "org-a" && ["update_purchase_requisition_atomic", "delete_purchase_requisition_atomic"].includes(x.name))).toBe(true);
    expect(state.writes.every((x) => !x.value?.organization_id || x.value.organization_id === "org-a")).toBe(true);
  });

  it("rejects foreign IDs and references before RPCs or writes", async () => {
    const collection = await import("../../app/api/procurement/requisitions/route.ts");
    const item = await import("../../app/api/procurement/requisitions/[id]/route.ts");
    const foreignBody = { company_id: "company-b", site_id: "site-b", items: [{ item_id: "item-b", uom_id: "uom-b", quantity: 1 }] };
    expect((await collection.POST(req("/x", { method: "POST", body: JSON.stringify(foreignBody) }))).status).toBe(403);
    const foreignGet = await item.GET(req("/x"), params("req-b")); expect(foreignGet.status, await foreignGet.clone().text()).toBe(404);
    expect((await item.PUT(req("/x", { method: "PUT", body: JSON.stringify(foreignBody) }), params("req-b"))).status).toBe(404);
    expect((await item.DELETE(req("/x", { method: "DELETE", body: JSON.stringify({ reason: "Foreign deletion attempt" }) }), params("req-b"))).status).toBe(404);
    expect(state.rpcs).toHaveLength(0); expect(state.writes).toHaveLength(0);
  });

  it("fails closed for an unknown host before any data or mutation access", async () => {
    state.host = "unknown.example.test";
    const collection = await import("../../app/api/procurement/requisitions/route.ts");
    const item = await import("../../app/api/procurement/requisitions/[id]/route.ts");
    const responses = await Promise.all([
      collection.GET(req("/x")), collection.POST(req("/x", { method: "POST", body: JSON.stringify({}) })), item.GET(req("/x"), params("req-a")), item.PUT(req("/x", { method: "PUT", body: JSON.stringify({}) }), params("req-a")), item.DELETE(req("/x", { method: "DELETE", body: JSON.stringify({ reason: "Unknown host attempt" }) }), params("req-a"))
    ]);
    expect(responses[0].status).toBe(403); expect(responses[1].status).toBe(403); for (const response of responses.slice(2)) expect(response.status).toBe(403);
    expect(state.rpcs).toHaveLength(0); expect(state.writes).toHaveLength(0);
  });

  it("fails closed before tenant data access when the requisition permission is absent", async () => {
    state.permissionAllowed = false;
    const collection = await import("../../app/api/procurement/requisitions/route.ts");
    const item = await import("../../app/api/procurement/requisitions/[id]/route.ts");
    const responses = await Promise.all([collection.GET(req("/x")), collection.POST(req("/x", { method: "POST", body: JSON.stringify({}) })), item.GET(req("/x"), params("req-a")), item.PUT(req("/x", { method: "PUT", body: JSON.stringify({}) }), params("req-a")), item.DELETE(req("/x", { method: "DELETE", body: JSON.stringify({ reason: "Permission attempt" }) }), params("req-a"))]);
    expect(responses[0].status).toBe(403); expect(responses[1].status).toBe(403); for (const response of responses.slice(2)) expect(response.status).toBe(403);
    expect(state.rpcs).toHaveLength(0); expect(state.writes).toHaveLength(0);
  });

  it("fails closed when the active organization membership is removed", async () => {
    const membership = rows.organization_memberships[0];
    membership.membership_status = "inactive";
    try {
      const collection = await import("../../app/api/procurement/requisitions/route.ts");
      const response = await collection.GET(req("/x"));
      expect(response.status).toBe(403);
      expect(state.rpcs).toHaveLength(0); expect(state.writes).toHaveLength(0);
    } finally {
      membership.membership_status = "active";
    }
  });

  it("uses the trusted tenant organization when account organizations are omitted", () => {
    const source = fs.readFileSync("lib/serverProcurementAccess.ts", "utf8");
    expect(source).toContain("context.tenantContext?.organizationId");
    expect(source).toContain("outside your organization access");
  });
});
