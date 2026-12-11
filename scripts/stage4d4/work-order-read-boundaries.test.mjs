import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", deny: false, signed: [], writes: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", is_primary: true, slug: "a" }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  organization_modules: [], user_roles: [], user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", company_code: "A" }, { id: "company-b", organization_id: "org-b", company_name: "B Company", company_code: "B" }],
  sites: [{ id: "site-a", organization_id: "org-a", site_name: "A Site", site_code: "A", status: "active" }, { id: "site-b", organization_id: "org-b", site_name: "B Site", site_code: "B", status: "active" }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", wo_number: "WO-A", status: "active", approval_status: "approved" }, { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", wo_number: "WO-B-SECRET", status: "active", approval_status: "approved" }],
  work_order_documents: [{ id: "doc-a", organization_id: "org-a", work_order_id: "wo-a", file_name: "a.pdf", file_path: "org-a/wo-a/a.pdf", file_url: "org-a/wo-a/a.pdf", uploaded_at: "2026-01-01", drive_sync_key: null }, { id: "doc-b", organization_id: "org-b", work_order_id: "wo-b", file_name: "b-secret.pdf", file_path: "org-b/wo-b/b.pdf", file_url: "org-b/wo-b/b.pdf", uploaded_at: "2026-01-01", drive_sync_key: null }],
  work_order_vendors: [], ra_bills: [], invoices: [], payments: [], debit_notes: [], vendors: [], changes: [],
};

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let result = clone(rows[table] || []);
  const q = {
    select() { return q; },
    eq(key, value) { result = result.filter((row) => row[key] === value); return q; },
    in(key, values) { result = result.filter((row) => values.includes(row[key])); return q; },
    not() { return q; },
    neq(key, value) { result = result.filter((row) => row[key] !== value); return q; },
    order() { return q; },
    range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}

const db = {
  from: query,
  storage: { from: () => ({ createSignedUrl: async (key) => { state.signed.push(key); return { data: { signedUrl: `signed://${key}` }, error: null }; } }) },
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"] })) }));
vi.mock("@/lib/serverPermissions", () => ({
  requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) } : ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] })),
  requireAnyPermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }) } : ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] })),
}));

const req = (url, init = {}) => new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } });
const params = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.deny = false; state.signed = []; state.writes = []; });

describe("Work Order signed-read tenant boundaries", () => {
  it("returns only Organization A documents and signs only A-owned storage", async () => {
    const route = await import("../../app/api/work-orders/documents/route.ts");
    const response = await route.GET(req("http://a.example.test/api/work-orders/documents?work_order_id=wo-a"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.documents.map((document) => document.id)).toEqual(["doc-a"]);
    expect(state.signed).toEqual(["org-a/wo-a/a.pdf"]);
    expect(JSON.stringify(body)).not.toContain("b-secret");

    const before = state.signed.length;
    const foreign = await route.GET(req("http://a.example.test/api/work-orders/documents?work_order_id=wo-b"));
    expect(foreign.status).toBe(404);
    expect(state.signed.length).toBe(before);
  });

  it("returns only Organization A Work Order details and rejects foreign, unknown-host, and denied reads", async () => {
    const route = await import("../../app/api/work-orders/[id]/details/route.ts");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response(JSON.stringify({ changes: [] }), { status: 200, headers: { "content-type": "application/json" } }));
    try {
      const own = await route.GET(req("http://a.example.test/api/work-orders/wo-a/details"), params("wo-a"));
      const body = await own.json();
      expect(own.status).toBe(200);
      expect(body.work_order.id).toBe("wo-a");
      expect(JSON.stringify(body)).not.toContain("WO-B-SECRET");
      expect((await route.GET(req("http://a.example.test/api/work-orders/wo-b/details"), params("wo-b"))).status).toBe(404);
      state.host = "unknown.example.test";
      expect((await route.GET(req("http://unknown.example.test/api/work-orders/wo-a/details"), params("wo-a"))).status).toBe(403);
      state.host = "a.example.test"; state.deny = true;
      expect((await route.GET(req("http://a.example.test/api/work-orders/wo-a/details"), params("wo-a"))).status).toBe(403);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
