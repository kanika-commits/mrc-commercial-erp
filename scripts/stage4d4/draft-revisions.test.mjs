import { beforeEach, describe, expect, it, vi } from "vitest";
import crypto from "node:crypto";

const state = { userId: "user-a", host: "mrc.local", queries: [], writes: [] };
const tables = {
  organization_domains: [{ hostname: "mrc.local", organization_id: "org-a", status: "active", slug: "mrc" }],
  organizations: [{ id: "org-a", slug: "mrc", status: "active" }, { id: "org-b", slug: "other", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }, { id: "company-b", organization_id: "org-b", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "company-a", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: "company-b", status: "active" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a" }],
  work_orders: [
    { id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", vendor_id: "vendor-a", creation_request_id: "create-a", approval_status: "draft", created_by: "user-a", wo_number: "A/WO/1", wo_date: "2026-01-01", wo_type: "Contractor", delivery_snapshot: {}, work_order_key_terms: { inclusions: ["I"], exclusions: ["E"] }, total_amount: 10 },
    { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", vendor_id: "vendor-b", creation_request_id: "create-b", approval_status: "draft", created_by: "user-b", wo_number: "B/WO/1", wo_date: "2026-01-01", wo_type: "Contractor", delivery_snapshot: {}, work_order_key_terms: { inclusions: ["I"], exclusions: ["E"] }, total_amount: 20 },
  ],
  work_order_vendors: [{ work_order_id: "wo-a", organization_id: "org-a", vendor_id: "vendor-a", vendor_role: "Main Contractor", is_primary: true }],
  work_order_items: [],
  work_order_pilot_revisions: [
    { id: "rev-a", organization_id: "org-a", work_order_id: "wo-a", revision_number: 1, status: "draft", applicable_date: "2026-01-02", creation_request_id: "rev-create-a", snapshot: { fields: { wo_number: "A/WO/1", company_id: "company-a", site_id: "site-a", vendor_id: "vendor-a" }, items: [] }, work_orders: null },
    { id: "rev-b", organization_id: "org-b", work_order_id: "wo-b", revision_number: 1, status: "draft", applicable_date: "2026-01-02", creation_request_id: "rev-create-b", snapshot: { fields: { wo_number: "B/WO/1", company_id: "company-b", site_id: "site-b", vendor_id: "vendor-b" }, items: [] }, work_orders: null },
  ],
  work_order_pilot_revision_items: [], work_order_pilot_revision_artifacts: [], vendor_contacts: [], profiles: [],
};

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let rows = clone(tables[table] || []); const filters = [];
  const q = {
    select() { return q; },
    eq(key, value) { filters.push(["eq", key, value]); rows = rows.filter((r) => r[key] === value); return q; },
    in(key, values) { filters.push(["in", key, values]); rows = rows.filter((r) => values.includes(r[key])); return q; },
    ilike(key, value) { filters.push(["ilike", key, value]); const needle = String(value).replaceAll("%", "").toLowerCase(); rows = rows.filter((r) => String(r[key] || "").toLowerCase().includes(needle)); return q; },
    neq(key, value) { filters.push(["neq", key, value]); rows = rows.filter((r) => r[key] !== value); return q; },
    not(key, op, value) { filters.push(["not", key, op, value]); if (op === "is" && value === null) rows = rows.filter((r) => r[key] !== null && r[key] !== undefined); return q; },
    order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { state.queries.push({ table, filters }); return Promise.resolve({ data: attach(rows[0], table), error: null }); },
    single() { state.queries.push({ table, filters }); return Promise.resolve({ data: attach(rows[0], table), error: null }); },
    then(resolve, reject) { state.queries.push({ table, filters }); return Promise.resolve({ data: rows.map((r) => attach(r, table)), error: null }).then(resolve, reject); },
    update(payload) { state.writes.push({ table, filters, payload }); rows = rows.map((r) => ({ ...r, ...payload })); return q; },
    insert(payload) { state.writes.push({ table, filters, payload }); return q; },
    upsert(payload) { state.writes.push({ table, filters, payload }); return q; },
    delete() { state.writes.push({ table, filters, delete: true }); return q; },
  }; return q;
}
function attach(row, table) {
  if (!row) return row;
  if (table === "work_order_pilot_revisions") {
    const order = tables.work_orders.find((o) => o.id === row.work_order_id);
    return { ...row, work_orders: order ? { creation_request_id: order.creation_request_id, organization_id: order.organization_id, approval_status: order.approval_status, company_id: order.company_id, site_id: order.site_id, wo_number: order.wo_number } : null };
  }
  return row;
}
const db = { from: query, storage: { from: () => ({ upload: async () => ({ data: {}, error: null }), download: async () => ({ data: new Blob(["pdf"]), error: null }) }) }, rpc: async () => ({ data: null, error: null }) };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service-role-key";

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => ({ user: { id: state.userId, email: "a@test" }, permissions: [], roleCodes: [], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], isGlobalAccess: false })) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ roleCodes: [], permissions: [], organizations: ["org-a"] })) }));
vi.mock("@/lib/workOrderPdfRenderer.server", () => ({ loadWorkOrderLetterheadAssets: vi.fn(async () => ({})), renderWorkOrderPdf: vi.fn(async () => new Uint8Array([1, 2, 3])) }));
vi.mock("@/lib/workOrderPdfPackage.server", () => ({ addWorkOrderDraftWatermark: vi.fn(async (x) => x), addWorkOrderPackagePageNumbers: vi.fn(async (x) => x) }));
vi.mock("@/lib/workOrderPilotRevisionPdf.server", () => ({ renderPilotRevisionPdf: vi.fn(async () => new Uint8Array([1, 2, 3])) }));
vi.mock("pdf-lib", () => ({ PDFDocument: { load: vi.fn(async () => ({ getPageCount: () => 1 })) } }));

const request = (method = "GET", body) => new Request(`http://${state.host}/api/work-orders`, { method, headers: { host: state.host, authorization: "Bearer synthetic", ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
const p = (id) => ({ params: Promise.resolve({ id }) });
const rp = (id, revisionId) => ({ params: Promise.resolve({ id, revisionId }) });
beforeEach(() => { state.userId = "user-a"; state.host = "mrc.local"; state.queries = []; state.writes = []; });

describe("Stage 4D-7 real draft/revision handlers", () => {
  it("reads Tenant A draft and revisions and renders its draft preview", async () => {
    const draft = await import("../../app/api/work-orders/drafts/[id]/route.ts");
    const preview = await import("../../app/api/work-orders/drafts/[id]/preview/route.ts");
    const revisions = await import("../../app/api/work-orders/[id]/revisions/route.ts");
    const revision = await import("../../app/api/work-orders/[id]/revisions/[revisionId]/route.ts");
    expect((await draft.GET(request(), p("wo-a"))).status).toBe(200);
    expect((await preview.GET(request(), p("wo-a"))).status).toBe(200);
    expect((await revisions.GET(request(), p("wo-a"))).status).toBe(200);
    expect((await revision.GET(request(), rp("wo-a", "rev-a"))).status).toBe(200);
  });

  it("keeps organization-level sites available in draft preview across company selection", async () => {
    const draftPreview = await import("../../app/api/work-orders/drafts/[id]/preview/route.ts");
    const originalSiteId = tables.work_orders[0].site_id;
    const originalAssignmentSiteId = tables.user_access_assignments[0].site_id;
    tables.sites.push({ id: "site-a-independent", organization_id: "org-a", company_id: "legacy-other-company", site_name: "Independent A Site", status: "active" });
    tables.work_orders[0].site_id = "site-a-independent";
    tables.user_access_assignments[0].site_id = "site-a-independent";
    try {
      state.queries = [];
      const response = await draftPreview.GET(request(), p("wo-a"));
      expect(response.status).toBe(200);
      expect(state.queries.some((q) => q.table === "sites" && q.filters.some((f) => f[1] === "organization_id" && f[2] === "org-a") && !q.filters.some((f) => f[1] === "company_id"))).toBe(true);
    } finally {
      tables.work_orders[0].site_id = originalSiteId;
      tables.user_access_assignments[0].site_id = originalAssignmentSiteId;
    }
  });

  it("updates Tenant A draft and revision with server-scoped predicates", async () => {
    const draft = await import("../../app/api/work-orders/drafts/[id]/route.ts");
    const revision = await import("../../app/api/work-orders/[id]/revisions/[revisionId]/route.ts");
    const draftBody = { payload: { wo_number: "A/WO/1", wo_type: "Daily Wage", company_id: "company-a", site_id: "site-a", vendor_id: "vendor-a", wo_date: "2026-01-01", items: [{ description: "Labor", unit: "day", unit_rate: 10 }], work_order_key_terms: { inclusions: [], exclusions: [] } } };
    expect((await draft.PATCH(request("PATCH", draftBody), p("wo-a"))).status).toBe(200);
    const snapshot = { fields: { wo_number: "A/WO/1", company_id: "company-a", site_id: "site-a", vendor_id: "vendor-a" }, items: [] };
    expect((await revision.PATCH(request("PATCH", { applicable_date: "2026-01-03", snapshot }), rp("wo-a", "rev-a"))).status).toBe(200);
    expect(state.writes.some((w) => w.table === "work_orders" && w.filters.some((f) => f[1] === "organization_id" && f[2] === "org-a"))).toBe(true);
    expect(state.writes.some((w) => w.table === "work_order_pilot_revisions" && w.filters.some((f) => f[1] === "organization_id" && f[2] === "org-a"))).toBe(true);
  });

  it("rejects Tenant B IDs across every real handler without foreign data", async () => {
    const draft = await import("../../app/api/work-orders/drafts/[id]/route.ts");
    const draftPreview = await import("../../app/api/work-orders/drafts/[id]/preview/route.ts");
    const revisions = await import("../../app/api/work-orders/[id]/revisions/route.ts");
    const revision = await import("../../app/api/work-orders/[id]/revisions/[revisionId]/route.ts");
    const revisionPreview = await import("../../app/api/work-orders/[id]/revisions/[revisionId]/preview/route.ts");
    const cases = [
      draft.GET(request(), p("wo-b")), draft.PATCH(request("PATCH", { payload: { company_id: "company-b", site_id: "site-b", vendor_id: "vendor-b" } }), p("wo-b")),
      draftPreview.GET(request(), p("wo-b")), revisions.GET(request(), p("wo-b")), revisions.POST(request("POST", { applicable_date: "2026-01-03", creation_request_id: "x" }), p("wo-b")),
      revision.GET(request(), rp("wo-b", "rev-b")), revision.PATCH(request("PATCH", {}), rp("wo-b", "rev-b")), revision.POST(request("POST", { action: "approve" }), rp("wo-b", "rev-b")), revisionPreview.POST(request("POST"), rp("wo-b", "rev-b")),
    ];
    for (const response of await Promise.all(cases)) expect(response.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(await Promise.all(cases.map((r) => r.then((x) => x.clone().text()))))).not.toContain("wo-b");
    expect(state.writes.every((w) => !w.payload || w.payload.organization_id !== "org-b")).toBe(true);
  });

  it("fails closed for unknown host and mismatched membership", async () => {
    const revisions = await import("../../app/api/work-orders/[id]/revisions/route.ts");
    state.host = "unknown.local";
    expect((await revisions.GET(request(), p("wo-a"))).status).toBeGreaterThanOrEqual(400);
    state.host = "mrc.local"; state.userId = "user-b";
    expect((await revisions.GET(request(), p("wo-a"))).status).toBeGreaterThanOrEqual(400);
  });

  it("fails closed when the user has no assignment for the tenant Work Order", async () => {
    const revisions = await import("../../app/api/work-orders/[id]/revisions/route.ts");
    const original = tables.user_access_assignments.slice();
    tables.user_access_assignments.length = 0;
    expect((await revisions.GET(request(), p("wo-a"))).status).toBeGreaterThanOrEqual(400);
    tables.user_access_assignments.push(...original);
  });

  it("creates, submits, approves, uploads an artifact, and previews Tenant A revision data", async () => {
    const revisions = await import("../../app/api/work-orders/[id]/revisions/route.ts");
    const revision = await import("../../app/api/work-orders/[id]/revisions/[revisionId]/route.ts");
    const preview = await import("../../app/api/work-orders/[id]/revisions/[revisionId]/preview/route.ts");
    tables.work_orders[0].approval_status = "approved";
    tables.work_order_pilot_revision_artifacts.push({ revision_id: "rev-a", organization_id: "org-a", storage_bucket: "work-order-documents", storage_path: "a.pdf", sha256: crypto.createHash("sha256").update("pdf").digest("hex"), byte_length: 3, page_count: 1 });
    expect((await revisions.POST(request("POST", { applicable_date: "2026-01-03", creation_request_id: "new-a" }), p("wo-a"))).status).toBe(201);
    expect((await revision.POST(request("POST", { action: "submit" }), rp("wo-a", "rev-a"))).status).toBe(200);
    tables.work_order_pilot_revisions[0].status = "submitted";
    expect((await revision.POST(request("POST", { action: "approve" }), rp("wo-a", "rev-a"))).status).toBe(200);
    tables.work_order_pilot_revisions[0].status = "submitted";
    expect((await revision.POST(request("POST", { action: "artifact", base64: Buffer.from("pdf").toString("base64") }), rp("wo-a", "rev-a"))).status).toBe(200);
    expect((await preview.POST(request("POST"), rp("wo-a", "rev-a"))).status).toBe(200);
    expect(state.writes.some((w) => w.table === "work_order_pilot_revisions" && w.payload?.organization_id === "org-a")).toBe(true);
  });

  it("rejects every lifecycle action when the parent Work Order belongs to Tenant B", async () => {
    const revisions = await import("../../app/api/work-orders/[id]/revisions/route.ts");
    const revision = await import("../../app/api/work-orders/[id]/revisions/[revisionId]/route.ts");
    const preview = await import("../../app/api/work-orders/[id]/revisions/[revisionId]/preview/route.ts");
    const responses = await Promise.all([
      revisions.POST(request("POST", { applicable_date: "2026-01-03", creation_request_id: "new-b" }), p("wo-b")),
      revision.POST(request("POST", { action: "submit" }), rp("wo-b", "rev-b")),
      revision.POST(request("POST", { action: "approve" }), rp("wo-b", "rev-b")),
      revision.POST(request("POST", { action: "artifact", base64: Buffer.from("pdf").toString("base64") }), rp("wo-b", "rev-b")),
      preview.POST(request("POST"), rp("wo-b", "rev-b")),
    ]);
    for (const response of responses) expect(response.status).toBeGreaterThanOrEqual(400);
    expect(state.writes.every((w) => w.payload?.organization_id !== "org-b")).toBe(true);
  });
});
