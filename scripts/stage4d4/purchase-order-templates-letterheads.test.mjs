import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultPoTemplateLayout } from "../../lib/procurement/poTemplateLayout";

const state = { host: "a.example.test", writes: [], storage: [], signed: [], trace: [], next: 0 };
const user = { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } };
const rows = {
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  profiles: [{ id: "user-a", email: user.email, status: "active" }], user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Co", company_code: "A", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "B Co", company_code: "B", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: null, status: "active" }],
  procurement_company_letterheads: [{ id: "lh-a", organization_id: "org-a", company_id: "company-a", letterhead_name: "A Letterhead", status: "inactive", is_default: false }, { id: "lh-delete", organization_id: "org-a", company_id: "company-a", letterhead_name: "Delete Me", status: "inactive", is_default: false }, { id: "lh-b", organization_id: "org-b", company_id: "company-b", letterhead_name: "B Letterhead", status: "inactive", is_default: false }],
  procurement_company_letterhead_versions: [{ id: "lhv-a", organization_id: "org-a", letterhead_id: "lh-a", version_number: 1, version_status: "draft", header_height_points: 150, footer_height_points: 125, content_gap_after_header_points: 8, content_gap_before_footer_points: 8 }, { id: "lhv-b", organization_id: "org-b", letterhead_id: "lh-b", version_number: 1, version_status: "draft" }],
  procurement_purchase_order_templates: [{ id: "tpl-a", organization_id: "org-a", company_id: "company-a", template_name: "A Template", template_code: "A-TPL", status: "active", is_default: false }, { id: "tpl-b", organization_id: "org-b", company_id: "company-b", template_name: "B Template", template_code: "B-TPL", status: "active", is_default: false }],
  procurement_purchase_order_template_versions: [{ id: "tplv-a", template_id: "tpl-a", version_number: 1, status: "active", layout_definition: defaultPoTemplateLayout(), readiness_status: "setup_required", source_storage_bucket: "procurement-po-template-documents", source_storage_path: "org-a/tpl/source.pdf" }, { id: "tplv-b", template_id: "tpl-b", version_number: 1, status: "active", layout_definition: defaultPoTemplateLayout(), readiness_status: "setup_required", source_storage_bucket: "procurement-po-template-documents", source_storage_path: "org-b/tpl/source.pdf" }],
  company_po_terms_templates: [{ id: "terms-a", organization_id: "org-a", company_id: "company-a", template_name: "Terms", is_default: true, status: "active" }],
  company_po_terms_sections: [], procurement_purchase_orders: []
};
const clone = (v) => JSON.parse(JSON.stringify(v));
function query(table, selection = "") {
  let data = clone(rows[table] || []);
  const q = {
    select(value) { selection = value || selection; return q; },
    eq(key, value) { data = data.filter((row) => { if (key === "template.organization_id") return rows.procurement_purchase_order_templates.find((t) => t.id === row.template_id)?.organization_id === value; if (key === "letterhead.organization_id") return rows.procurement_company_letterheads.find((h) => h.id === row.letterhead_id)?.organization_id === value; return row?.[key] === value; }); return q; },
    in(key, values) { data = data.filter((row) => values.includes(row?.[key])); return q; },
    order() { return q; }, limit() { return q; }, range() { return q; },
    insert(value) { const inserted = Array.isArray(value) ? value : [value]; const materialized = inserted.map((row) => ({ id: row.id || `new-${++state.next}`, ...row })); rows[table] = [...(rows[table] || []), ...clone(materialized)]; data = materialized; state.trace.push({ table, op: "insert", value }); state.writes.push({ table, op: "insert", rows: clone(materialized) }); return q; },
    update(value) { state.writes.push({ table, op: "update", value: clone(value) }); data = data.map((row) => ({ ...row, ...value })); return q; },
    delete() { state.writes.push({ table, op: "delete" }); return q; },
    maybeSingle() { return Promise.resolve({ data: withRelations(table, data[0], selection), error: null }); },
    single() { return Promise.resolve({ data: withRelations(table, data[0] || { id: `new-${++state.next}` }, selection), error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: data.map((row) => withRelations(table, row, selection)), error: null, count: data.length }).then(resolve, reject); }
  };
  return q;
}
function withRelations(table, row, selection) {
  if (!row) return null;
  const out = clone(row);
  if (table === "procurement_company_letterheads" && selection.includes("versions:")) out.versions = clone(rows.procurement_company_letterhead_versions.filter((v) => v.letterhead_id === row.id));
  if (table === "procurement_company_letterhead_versions" && selection.includes("letterhead:")) out.letterhead = clone(rows.procurement_company_letterheads.find((h) => h.id === row.letterhead_id) || {});
  if (table === "procurement_purchase_order_templates" && selection.includes("versions:")) out.versions = clone(rows.procurement_purchase_order_template_versions.filter((v) => v.template_id === row.id));
  if (table === "procurement_purchase_order_template_versions" && selection.includes("template:")) out.template = [{ organization_id: rows.procurement_purchase_order_templates.find((t) => t.id === row.template_id)?.organization_id }];
  return out;
}
const db = {
  from: (table) => query(table),
  rpc: vi.fn(async () => ({ data: null, error: null })),
  storage: { from: (bucket) => ({ createSignedUrl: vi.fn(async (key) => { state.signed.push({ bucket, key }); return { data: { signedUrl: `https://signed/${key}` }, error: null }; }), createSignedUploadUrl: vi.fn(async (path) => { state.storage.push({ op: "signed-upload", bucket, path }); return { data: { token: "token", signedUrl: `https://upload/${path}` }, error: null }; }), upload: vi.fn(async (key) => { state.storage.push({ op: "upload", bucket, key }); return { data: {}, error: null }; }), remove: vi.fn(async (keys) => { state.storage.push({ op: "remove", bucket, keys }); return { error: null }; }) }) }
};
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [] })), requireAnyPermission: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [] })) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ user, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], isGlobalAccess: false })) }));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => {}) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic"; process.env.PRIVATE_STORAGE_PROVIDER = "supabase";
const req = (url, options = {}) => { const { headers: extra, body, ...rest } = options; const contentType = body instanceof FormData ? {} : body instanceof URLSearchParams ? { "content-type": "application/x-www-form-urlencoded" } : { "content-type": "application/json" }; const headers = { host: state.host, authorization: "Bearer synthetic", ...contentType, ...extra }; return new Request(`http://${state.host}${url}`, { ...rest, body, headers }); };
beforeEach(() => { state.host = "a.example.test"; state.writes = []; state.storage = []; state.signed = []; state.trace = []; });

describe("Stage 4G-4E PO letterhead and template boundaries", () => {
  it("invokes all ten actual handlers and keeps successful tenant data in A", async () => {
    const letterheads = await import("../../app/api/procurement/purchase-orders/letterheads/route.ts");
    const layout = await import("../../app/api/procurement/purchase-orders/template-layout/route.ts");
    const source = await import("../../app/api/procurement/purchase-orders/template-source/route.ts");
    expect((await letterheads.GET(req("/x"))).status).toBe(200);
    const form = new FormData(); form.set("company_id", "company-a"); form.set("letterhead_name", "New A");
    const createdLetterhead = await letterheads.POST(req("/x", { method: "POST", body: form })); expect(createdLetterhead.status, `${await createdLetterhead.clone().text()} trace=${JSON.stringify(state.trace)}`).toBe(200);
    expect((await letterheads.PUT(req("/x", { method: "PUT", body: new URLSearchParams({ version_id: "lhv-a", header_height_points: "140" }) }))).status).toBe(200);
    expect((await letterheads.PATCH(req("/x", { method: "PATCH", body: JSON.stringify({ version_id: "lhv-a", action: "toggle" }) }))).status).toBe(200);
    expect((await letterheads.DELETE(req("/x", { method: "DELETE", body: JSON.stringify({ letterhead_id: "lh-delete" }) }))).status).toBe(200);
    expect((await layout.GET(req("/x?id=tpl-a"))).status).toBe(200);
    expect((await layout.PUT(req("/x?id=tpl-a", { method: "PUT", body: JSON.stringify({ layout: defaultPoTemplateLayout() }) }))).status).toBe(200);
    expect((await layout.POST(req("/x?id=tpl-a", { method: "POST", body: JSON.stringify({ scenario: "short" }) }))).status).toBe(200);
    expect((await source.POST(req("/x", { method: "POST", body: JSON.stringify({ organization_id: "org-b", company_id: "company-a", filename: "source.pdf", mime_type: "application/pdf", size_bytes: 10 }) }))).status).toBe(200);
    expect((await source.GET(req("/x?version_id=tplv-a"))).status).toBe(200);
    expect(state.writes.some((w) => w.rows?.some((r) => r.organization_id && r.organization_id !== "org-a"))).toBe(false);
    expect(state.storage.every((x) => String(x.path || x.key || "").startsWith("org-a/"))).toBe(true);
    expect(state.signed.every((x) => x.key.startsWith("org-a/"))).toBe(true);
  });

  it("rejects unknown host for every method before database or storage side effects", async () => {
    state.host = "unknown.example.test";
    const letterheads = await import("../../app/api/procurement/purchase-orders/letterheads/route.ts");
    const layout = await import("../../app/api/procurement/purchase-orders/template-layout/route.ts");
    const source = await import("../../app/api/procurement/purchase-orders/template-source/route.ts");
    const form = new FormData(); form.set("company_id", "company-a"); form.set("letterhead_name", "bad");
    const responses = await Promise.all([
      letterheads.GET(req("/x")), letterheads.POST(req("/x", { method: "POST", body: form })), letterheads.PUT(req("/x", { method: "PUT", body: new URLSearchParams({ version_id: "lhv-a" }) })), letterheads.PATCH(req("/x", { method: "PATCH", body: JSON.stringify({ version_id: "lhv-a", action: "toggle" }) })), letterheads.DELETE(req("/x", { method: "DELETE", body: JSON.stringify({ version_id: "lhv-a" }) })),
      layout.GET(req("/x?id=tpl-a")), layout.PUT(req("/x?id=tpl-a", { method: "PUT", body: JSON.stringify({ layout: defaultPoTemplateLayout() }) })), layout.POST(req("/x?id=tpl-a", { method: "POST", body: JSON.stringify({}) })), source.GET(req("/x?version_id=tplv-a")), source.POST(req("/x", { method: "POST", body: JSON.stringify({ organization_id: "org-a", company_id: "company-a", filename: "x.pdf", mime_type: "application/pdf", size_bytes: 10 }) }))
    ]);
    for (const response of responses) expect(response.status).toBe(403);
    expect(state.writes).toHaveLength(0); expect(state.storage).toHaveLength(0); expect(state.signed).toHaveLength(0);
  });

  it("rejects foreign letterhead, template, and source identifiers before side effects", async () => {
    const letterheads = await import("../../app/api/procurement/purchase-orders/letterheads/route.ts");
    const layout = await import("../../app/api/procurement/purchase-orders/template-layout/route.ts");
    const source = await import("../../app/api/procurement/purchase-orders/template-source/route.ts");
    const responses = await Promise.all([
      letterheads.GET(req("/x?version_id=lhv-b")),
      letterheads.PUT(req("/x", { method: "PUT", body: new URLSearchParams({ version_id: "lhv-b" }) })),
      letterheads.PATCH(req("/x", { method: "PATCH", body: JSON.stringify({ version_id: "lhv-b", action: "toggle" }) })),
      letterheads.DELETE(req("/x", { method: "DELETE", body: JSON.stringify({ version_id: "lhv-b" }) })),
      layout.GET(req("/x?id=tpl-b")), layout.PUT(req("/x?id=tpl-b", { method: "PUT", body: JSON.stringify({ layout: defaultPoTemplateLayout() }) })), layout.POST(req("/x?id=tpl-b", { method: "POST", body: JSON.stringify({}) })),
      source.GET(req("/x?version_id=tplv-b"))
    ]);
    expect(responses.every((response) => [403, 404].includes(response.status))).toBe(true);
    expect(state.writes).toHaveLength(0); expect(state.storage).toHaveLength(0); expect(state.signed).toHaveLength(0);
  });
});
