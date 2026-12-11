import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

const state = { host: "a.example.test", rpcs: [], writes: [], permissionAllowed: true };
const user = { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } };
const rows = {
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }], organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" }], organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active" }], profiles: [{ id: "user-a", email: user.email, status: "active" }], user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [], user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }, { id: "company-b", organization_id: "org-b", status: "active" }], sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: null, status: "active" }],
  purchase_requisitions: [
    { id: "req-submit", organization_id: "org-a", company_id: "company-a", site_id: "site-a", requisition_number: "PR-A-S", status: "draft", procurement_flow: "standard", items: [{ id: "line-submit", required_by_date: "2026-12-01" }] },
    { id: "req-workflow", organization_id: "org-a", company_id: "company-a", site_id: "site-a", requisition_number: "PR-A-W", status: "pending_approval", procurement_flow: "standard", current_approval_layer: 1, approval_workflow_version: 1, items: [] },
    { id: "req-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", requisition_number: "PR-B", status: "draft", procurement_flow: "standard", items: [] }
  ],
  purchase_requisition_line_approval_state: [], purchase_requisition_approval_steps: [{ requisition_id: "req-workflow", workflow_version: 1, submission_cycle: 1, layer_number: 1, status: "pending", approver_user_id: "user-a" }], purchase_requisition_line_approval_steps: [], purchase_requisition_items: [], procurement_items: [{ id: "item-a", organization_id: "org-a", default_uom_id: "uom-a", status: "active" }], procurement_uoms: [{ id: "uom-a", organization_id: "org-a", uom_code: "EA", status: "active" }]
};
const clone = (v) => JSON.parse(JSON.stringify(v));
function query(table) { let data = clone(rows[table] || []); const q = { select() { return q; }, eq(k, v) { data = data.filter((r) => r?.[k] === v); return q; }, in(k, v) { data = data.filter((r) => v.includes(r?.[k])); return q; }, neq(k, v) { data = data.filter((r) => r?.[k] !== v); return q; }, order() { return q; }, limit() { return q; }, maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); }, then(resolve, reject) { return Promise.resolve({ data, error: null, count: data.length }).then(resolve, reject); }, update(value) { state.writes.push({ table, value }); return q; } }; return q; }
const db = { from: (table) => query(table), rpc: vi.fn(async (name, args) => { state.rpcs.push({ name, args }); return { data: { ok: true }, error: null }; }) };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["super_admin"], permissions: [] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })), requireAnyPermission: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [] })) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], isGlobalAccess: false })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
const req = (url, options = {}) => new Request(`http://${state.host}${url}`, { ...options, headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json", ...(options.headers || {}) } });
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.rpcs = []; state.writes = []; state.permissionAllowed = true; });

describe("Stage 4G-5B requisition workflow boundaries", () => {
  it("keeps new requisitions on the supported standard approval path", () => {
    const source = fs.readFileSync("app/api/procurement/requisitions/route.ts", "utf8");
    expect(source).not.toContain('update({ procurement_flow: "billing_engineer" })');
  });

  it("reloads a requisition through the same organization/site validator as create", () => {
    const source = fs.readFileSync("app/api/procurement/requisitions/[id]/submit/route.ts", "utf8");
    expect(source).toContain("validateOrganizationSiteAccess(admin, auth, data.company_id, data.site_id)");
    expect(source).not.toContain("applyCompanySiteAccess(query, auth)");
    expect(source).toContain("purchase_requisition_items!purchase_requisition_items_requisition_org_fk");
  });
  it("executes same-tenant submit and approval workflow mutations", async () => {
    const submit = await import("../../app/api/procurement/requisitions/[id]/submit/route.ts");
    const approve = await import("../../app/api/procurement/requisitions/[id]/approve/route.ts");
    const reject = await import("../../app/api/procurement/requisitions/[id]/reject/route.ts");
    const sendBack = await import("../../app/api/procurement/requisitions/[id]/send-back/route.ts");
    const edit = await import("../../app/api/procurement/requisitions/[id]/approval-edit/route.ts");
    expect((await submit.POST(req("/x", { method: "POST", body: "{}" }), ctx("req-submit"))).status).toBe(200);
    expect((await approve.POST(req("/x", { method: "POST", body: JSON.stringify({ note: "approve", line_keys: ["line-a"] }) }), ctx("req-workflow"))).status).toBe(200);
    expect((await reject.POST(req("/x", { method: "POST", body: JSON.stringify({ reason: "reject reason" }) }), ctx("req-workflow"))).status).toBe(200);
    expect((await sendBack.POST(req("/x", { method: "POST", body: JSON.stringify({ reason: "send back reason" }) }), ctx("req-workflow"))).status).toBe(200);
    expect((await edit.PUT(req("/x", { method: "PUT", body: JSON.stringify({ items: [{ item_id: "item-a", uom_id: "uom-a", quantity: 1, required_by_date: "2026-12-01", purpose: "A" }] }) }), ctx("req-workflow"))).status).toBe(200);
    expect(state.rpcs).toHaveLength(5);
    for (const call of state.rpcs) {
      expect(call.args.p_requisition_id).toBeTruthy();
      expect(call.args.p_organization_id || call.args.p_actor?.organization_id).toBe("org-a");
    }
  });

  it("rejects foreign requisition IDs before any RPC or audit-side write", async () => {
    const submit = await import("../../app/api/procurement/requisitions/[id]/submit/route.ts");
    const approve = await import("../../app/api/procurement/requisitions/[id]/approve/route.ts");
    const reject = await import("../../app/api/procurement/requisitions/[id]/reject/route.ts");
    const sendBack = await import("../../app/api/procurement/requisitions/[id]/send-back/route.ts");
    const edit = await import("../../app/api/procurement/requisitions/[id]/approval-edit/route.ts");
    const responses = await Promise.all([submit.POST(req("/x", { method: "POST", body: "{}" }), ctx("req-b")), approve.POST(req("/x", { method: "POST", body: JSON.stringify({ line_keys: ["x"] }) }), ctx("req-b")), reject.POST(req("/x", { method: "POST", body: JSON.stringify({ reason: "foreign rejection" }) }), ctx("req-b")), sendBack.POST(req("/x", { method: "POST", body: JSON.stringify({ reason: "foreign send back" }) }), ctx("req-b")), edit.PUT(req("/x", { method: "PUT", body: JSON.stringify({ items: [] }) }), ctx("req-b"))]);
    for (const [index, response] of responses.entries()) expect([404, 409, 403], `handler ${index}: ${await response.clone().text()}`).toContain(response.status);
    expect(state.rpcs).toHaveLength(0); expect(state.writes).toHaveLength(0);
  });

  it("fails closed for unknown host, inactive membership, and missing permission", async () => {
    const submit = await import("../../app/api/procurement/requisitions/[id]/submit/route.ts");
    state.host = "unknown.example.test";
    expect((await submit.POST(req("/x", { method: "POST", body: "{}" }), ctx("req-submit"))).status).toBe(403);
    rows.organization_memberships[0].membership_status = "inactive"; state.host = "a.example.test";
    expect((await submit.POST(req("/x", { method: "POST", body: "{}" }), ctx("req-submit"))).status).toBe(403);
    rows.organization_memberships[0].membership_status = "active"; state.permissionAllowed = false;
    expect((await submit.POST(req("/x", { method: "POST", body: "{}" }), ctx("req-submit"))).status).toBe(403);
    expect(state.rpcs).toHaveLength(0); expect(state.writes).toHaveLength(0);
  });
});
