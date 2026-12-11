import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { userId: "user-a", host: "unknown.local" };
const rows = {
  organization_domains: [{ hostname: "mrc.local", organization_id: "org-a", status: "active" }],
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active" }],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company" }, { id: "company-b", organization_id: "org-b", company_name: "B Company" }],
  sites: [{ id: "site-a", organization_id: "org-a", site_name: "A Site", status: "active" }, { id: "site-b", organization_id: "org-b", site_name: "B Site", status: "active" }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", approval_status: "approved", creation_request_id: "cr-a", wo_number: "A-1" }, { id: "wo-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", approval_status: "approved", creation_request_id: "cr-b", wo_number: "B-1" }],
  work_order_pilot_ra_bills: [{ id: "00000000-0000-4000-8000-000000000001", organization_id: "org-a", work_order_id: "wo-a", bill_number: "A-RA-1", status: "submitted", created_by: "user-a", cycles: [{ id: "cycle-a", cycle_number: 1, status: "submitted", attachment_manifest: [] }], work_order: { organization_id: "org-a", approval_status: "approved", creation_request_id: "cr-a", companies: { company_name: "A Company" }, sites: { site_name: "A Site" }, work_order_vendors: [] } }, { id: "00000000-0000-4000-8000-000000000002", organization_id: "org-b", work_order_id: "wo-b", bill_number: "B-RA-1", status: "submitted", created_by: "user-b", cycles: [{ id: "cycle-b", cycle_number: 1, status: "submitted", attachment_manifest: [] }], work_order: { organization_id: "org-b", approval_status: "approved", creation_request_id: "cr-b", companies: { company_name: "B Company" }, sites: { site_name: "B Site" }, work_order_vendors: [] } }],
  work_order_pilot_ra_bill_review_cycles: [], work_order_pilot_ra_bill_reviewed_artifacts: [], profiles: [{ id: "user-a", full_name: "A", email: "a@test" }],
  ra_bills: [], debit_notes: [], credit_notes: [], work_order_pilot_revisions: [], work_order_pilot_ra_bill_deletion_audit: [],
};
function queryFor(table) { let result = [...(rows[table] || [])]; const filters = []; let q; const nested = (row, key) => key.split(".").reduce((v, part) => v?.[part], row);
  q = { select: () => q, eq: (k, v) => { filters.push([k, v]); result = result.filter((r) => (nested(r, k) ?? r[k]) === v); return q; }, not: (k, op, v) => { if (op === "is" && v === null) result = result.filter((r) => (nested(r, k) ?? r[k]) !== null); return q; }, is: (k, v) => { if (v === null) result = result.filter((r) => (nested(r, k) ?? r[k]) == null); return q; }, neq: (k, v) => { result = result.filter((r) => (nested(r, k) ?? r[k]) !== v); return q; }, ilike: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: result[0] || null, error: null }), then: (resolve, reject) => Promise.resolve({ data: result, error: null }).then(resolve, reject) }; Object.defineProperty(q, "in", { value: (k, vs) => { filters.push([k, vs]); result = result.filter((r) => vs.includes(nested(r, k) ?? r[k])); return q; }, enumerable: true }); return q; }
const db = { from: (table) => queryFor(table), storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "synthetic://signed" }, error: null }) }) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async () => ({ roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"] })) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => ({ user: { id: state.userId, email: "a@test", user_metadata: {} }, permissions: [], roleCodes: ["super_admin"], organizations: ["org-a"], companies: ["company-a"], sites: ["site-a"], isGlobalAccess: false })) }));
vi.mock("@/app/api/approvals/_shared", () => ({ loadApprovalScope: vi.fn(async () => ({ organizationScope: ["org-a"], assignments: [] })), loadAllowedWorkOrderIds: vi.fn(async () => ["wo-a"]), applyWorkOrderScope: vi.fn((q) => q) }));

const request = () => new Request(`http://${state.host}/api/work-orders`, { headers: { host: state.host, authorization: "Bearer synthetic" } });
const params = (id = "00000000-0000-4000-8000-000000000001") => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.userId = "user-a"; state.host = "mrc.local"; rows.organization_memberships[0].membership_status = "active"; });

describe("Stage 4E-5A-R3 actual Pilot RA Bill GET handlers", () => {
  it("reads only tenant A data through every actual GET handler", async () => {
    const list = await import("../../app/api/work-orders/pilot-ra-bills/route.ts");
    const item = await import("../../app/api/work-orders/pilot-ra-bills/[id]/route.ts");
    const detail = await import("../../app/api/work-orders/pilot-ra-bills/[id]/detail/route.ts");
    const approvals = await import("../../app/api/work-orders/pilot-ra-bills/approvals/route.ts");
    const approvalItem = await import("../../app/api/work-orders/pilot-ra-bills/approvals/[id]/route.ts");
    for (const [name, response] of [["list", await list.GET(request())], ["item", await item.GET(request(), params())], ["detail", await detail.GET(request(), params())], ["approvals", await approvals.GET(request())], ["approval-item", await approvalItem.GET(request(), params())]]) { const body = await response.text(); expect(response.status, `${name}: ${body}`).toBe(200); expect(body).toContain("A-RA-1"); expect(body).not.toContain("B-RA-1"); expect(body).not.toContain("B Company"); }
  });
  it("rejects foreign bill IDs and unknown hosts for every actual handler", async () => {
    const list = await import("../../app/api/work-orders/pilot-ra-bills/route.ts"); const item = await import("../../app/api/work-orders/pilot-ra-bills/[id]/route.ts"); const detail = await import("../../app/api/work-orders/pilot-ra-bills/[id]/detail/route.ts"); const approvals = await import("../../app/api/work-orders/pilot-ra-bills/approvals/route.ts"); const approvalItem = await import("../../app/api/work-orders/pilot-ra-bills/approvals/[id]/route.ts");
    const foreign = params("00000000-0000-4000-8000-000000000002");
    for (const response of [await item.GET(request(), foreign), await detail.GET(request(), foreign), await approvalItem.GET(request(), foreign)]) { expect(response.status).not.toBe(200); expect(await response.text()).not.toContain("B-RA-1"); }
    state.host = "unknown.local"; expect((await list.GET(request())).status).toBe(403); expect((await approvals.GET(request())).status).toBe(403);
  });
});
