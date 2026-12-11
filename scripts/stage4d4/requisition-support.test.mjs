import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

const state = { host: "a.example.test", rpcs: [], writes: [], storage: [], permissionAllowed: true };
const user = { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } };
const rows = {
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }],
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active" }],
  profiles: [{ id: "user-a", full_name: "A User", email: user.email, status: "active" }, { id: "user-b", full_name: "B User", email: "b@example.test", status: "active" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }, { user_id: "user-a", organization_id: "org-a", company_id: null, site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Co", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "B Co", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", site_name: "A Site", site_code: "A", company_id: "legacy-company", status: "active" }, { id: "site-b", organization_id: "org-b", site_name: "B Site", site_code: "B", company_id: null, status: "active" }],
  purchase_requisitions: [{ id: "req-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", requisition_number: "PR-A", status: "draft", current_approval_layer: 1, approval_workflow_version: 1 }, { id: "req-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", requisition_number: "PR-B", status: "draft", current_approval_layer: 1, approval_workflow_version: 1 }],
  purchase_requisition_documents: [{ id: "doc-a", organization_id: "org-a", requisition_id: "req-a", storage_bucket: "purchase-requisition-documents", storage_key: "org-a/req-a/doc-a.pdf", original_file_name: "a.pdf", status: "active" }, { id: "doc-b", organization_id: "org-b", requisition_id: "req-b", storage_bucket: "purchase-requisition-documents", storage_key: "org-b/req-b/doc-b.pdf", original_file_name: "b.pdf", status: "active" }],
  purchase_requisition_activity_events: [{ id: "activity-a", organization_id: "org-a", requisition_id: "req-a", action_type: "created", created_at: "2026-01-02", actor_name: "A User", event_note: "A only" }, { id: "activity-b", organization_id: "org-b", requisition_id: "req-b", action_type: "created", created_at: "2026-01-03", actor_name: "B User", event_note: "B secret" }],
  purchase_requisition_line_approval_steps: [], purchase_requisition_approval_steps: [], purchase_requisition_events: [], purchase_requisition_items: [{ requisition_id: "req-a", line_key: "line-a", item_name_snapshot: "A item", item_code_snapshot: "A-1" }],
  purchase_requisition_line_approval_state: [], purchase_requisition_approval_configurations: [], purchase_requisition_approval_layers: [],
  hr_employees: [{ id: "employee-a", organization_id: "org-a", employee_code: "EA", employee_name: "A Employee", site_id: "site-a", status: "active", site: { id: "site-a", site_name: "A Site", site_code: "A" }, designation: { designation_name: "Engineer" } }, { id: "employee-b", organization_id: "org-b", employee_code: "EB", employee_name: "B Employee", site_id: "site-b", status: "active", site: { id: "site-b", site_name: "B Site", site_code: "B" }, designation: { designation_name: "Engineer" } }],
  hr_designations: [],
};

const clone = (value) => JSON.parse(JSON.stringify(value));
function query(table) {
  let data = clone(rows[table] || []);
  const q = {
    select() { return q; },
    eq(key, value) { data = data.filter((row) => row?.[key] === value); return q; },
    in(key, values) { data = data.filter((row) => values.includes(row?.[key])); return q; },
    neq(key, value) { data = data.filter((row) => row?.[key] !== value); return q; },
    order() { return q; },
    limit() { return q; },
    range() { return q; },
    maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
    single() { return Promise.resolve({ data: data[0] || null, error: data[0] ? null : new Error("not found") }); },
    update(value) { state.writes.push({ table, type: "update", value }); return q; },
    insert(value) { state.writes.push({ table, type: "insert", value }); return q; },
    then(resolve, reject) { return Promise.resolve({ data, error: null, count: data.length }).then(resolve, reject); },
  };
  return q;
}
const db = {
  from: (table) => query(table),
  rpc: vi.fn(async (name, args) => { state.rpcs.push({ name, args }); return { data: { configuration_id: "config-a", workflow_version: 1, ok: true }, error: null }; }),
};
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["super_admin"], permissions: [] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })), requireAnyPermission: vi.fn(async () => state.permissionAllowed ? ({ user, roleCodes: ["super_admin"], permissions: [] }) : ({ response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) })), hasServerPermission: vi.fn(() => true) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], isGlobalAccess: false })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
vi.mock("@/lib/storage/privateStorage", () => ({ safeObjectKey: (parts) => parts.join("/"), createPrivateStorageAdapter: vi.fn(() => ({ createSignedReadUrl: vi.fn(async (input) => { state.storage.push({ type: "sign", input }); return "signed-a"; }), upload: vi.fn(async (input) => { state.storage.push({ type: "upload", input }); return { provider: "supabase", bucket: input.bucket, key: input.key, originalFileName: input.file.name, mimeType: input.file.type, sizeBytes: input.file.size, checksum: "checksum-a" }; }), delete: vi.fn(async (input) => { state.storage.push({ type: "delete", input }); }) })) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
const req = (url, options = {}) => new Request(`http://${state.host}${url}`, { ...options, headers: { host: state.host, authorization: "Bearer synthetic", ...(options.body instanceof FormData ? {} : { "content-type": "application/json" }), ...(options.headers || {}) } });
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.rpcs.length = 0; state.writes.length = 0; state.storage.length = 0; state.permissionAllowed = true; });

describe("Stage 4G-5C requisition support boundaries", () => {
  it("pins requested-by site embedding to the tenant-safe relationship", () => {
    const source = fs.readFileSync("app/api/procurement/requisitions/requested-by-options/route.ts", "utf8");
    expect(source).toContain("sites!hr_employees_site_organization_fkey");
    expect(source).toContain("hr_designations!hr_employees_designation_organization_fkey");
  });

  it("keeps material selection stateful across the async make lookup", () => {
    const source = fs.readFileSync("app/purchase/requisitions/RequisitionForm.tsx", "utf8");
    expect(source).toContain("setDraftTypeId((current) => item.item_type_id || current)");
    expect(source).toContain("setDraftLine((current) => ({ ...current, approved_makes: makes }));");
    expect(source).toContain("onMouseDown={(e) => e.preventDefault()}");
    expect(source).toContain("const committedLine = { ...draftLine");
    expect(source).toContain("setLines((current) => [...current, committedLine])");
  });
  it("runs document GET/POST/DELETE for the tenant-owned requisition and scopes storage", async () => {
    const route = await import("../../app/api/procurement/requisitions/[id]/documents/route.ts");
    const get = await route.GET(req("/api?document_id=doc-a"), ctx("req-a"));
    expect(get.status).toBe(200); expect((await get.json()).url).toBe("signed-a");
    const form = new FormData(); form.append("file", new File(["A"], "a.txt", { type: "text/plain" }));
    const post = await route.POST(req("/api", { method: "POST", body: form }), ctx("req-a")); expect(post.status).toBe(200);
    expect((await route.DELETE(req("/api?document_id=doc-a", { method: "DELETE" }), ctx("req-a"))).status).toBe(200);
    expect(state.storage[0].input.key).toContain("org-a/req-a/");
    expect(state.storage.at(-1).input.key).toBe("org-a/req-a/doc-a.pdf");
    expect(state.rpcs.every((call) => call.args.p_organization_id === "org-a")).toBe(true);
    const foreign = await route.GET(req("/api?document_id=doc-b"), ctx("req-a"));
    expect(foreign.status).toBe(404); expect(state.storage.filter((x) => x.type === "sign")).toHaveLength(1);
  });

  it("returns only the selected requisition's activity and rejects the foreign parent", async () => {
    const route = await import("../../app/api/procurement/requisitions/[id]/activity/route.ts");
    const response = await route.GET(req("/api"), ctx("req-a"));
    expect(response.status).toBe(200); const body = await response.json(); expect(body.activities.map((x) => x.id)).toContain("activity-a"); expect(JSON.stringify(body)).not.toContain("B secret");
    expect((await route.GET(req("/api"), ctx("req-b"))).status).toBe(404);
  });

  it("scopes configuration GET/PUT and carries the verified organization in the RPC scope", async () => {
    const route = await import("../../app/api/procurement/requisitions/configuration/route.ts");
    const get = await route.GET(req("/api?company_id=company-a&site_id=site-a")); expect(get.status).toBe(200); expect(JSON.stringify(await get.json())).not.toContain("company-b");
    const put = await route.PUT(req("/api", { method: "PUT", body: JSON.stringify({ company_id: "company-a", site_id: "site-a", layer_count: 1, layers: [{ stage_name: "Approval", approver_user_id: "user-a" }] }) }));
    expect(put.status).toBe(200); expect(state.rpcs.at(-1).args.p_scope.organization_id).toBe("org-a");
    const foreign = await route.PUT(req("/api", { method: "PUT", body: JSON.stringify({ company_id: "company-b", site_id: "site-b", layer_count: 1, layers: [{ stage_name: "Approval", approver_user_id: "user-a" }] }) }));
    expect(foreign.status).toBe(403); expect(state.rpcs).toHaveLength(1);
  });

  it("returns only organization-authorized requested-by employees and accepts a legacy-mismatched Site", async () => {
    const route = await import("../../app/api/procurement/requisitions/requested-by-options/route.ts");
    const response = await route.GET(req("/api?company_id=company-a&site_id=site-a"));
    expect(response.status).toBe(200); const body = await response.json(); expect(body.employees.map((x) => x.id)).toEqual(["employee-a"]);
    expect((await route.GET(req("/api?company_id=company-b&site_id=site-b"))).status).toBe(403);
  });

  it("fails closed for unknown host, inactive membership, and permission failure before support side effects", async () => {
    const route = await import("../../app/api/procurement/requisitions/[id]/documents/route.ts");
    state.host = "unknown.example.test"; expect((await route.GET(req("/api"), ctx("req-a"))).status).toBe(403);
    state.host = "a.example.test"; rows.organization_memberships[0].membership_status = "inactive"; expect((await route.GET(req("/api"), ctx("req-a"))).status).toBe(403); rows.organization_memberships[0].membership_status = "active";
    state.permissionAllowed = false; expect((await route.GET(req("/api"), ctx("req-a"))).status).toBe(403); expect(state.storage).toHaveLength(0);
  });
});
