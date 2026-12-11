import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", writes: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }],
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  hr_employees: [],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin" }],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  user_permissions: [], role_permissions: [], organization_modules: [],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", status: "active" }],
  labour_wage_periods: [
    { id: "wage-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", contractor_profile_id: "contractor-a", attendance_period_id: "attendance-period-a", period_month: "2026-01-01", status: "draft", summary: {} },
    { id: "wage-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", contractor_profile_id: "contractor-b", period_month: "2026-01-01", status: "draft", summary: { secret: "B" } },
  ],
  labour_attendance_periods: [],
  labour_attendance_periods: [{ id: "attendance-period-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", status: "finalized", period_month: "2026-01-01" }],
  labour_site_attendance_policies: [{ id: "policy-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", status: "active", effective_to: null, shift_start_time: "09:00", shift_end_time: "18:00" }],
  labour_attendance: [{ id: "attendance-a", period_id: "attendance-period-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", labour_worker_id: "worker-a", status: "present", commercial_model: "contract_basis", attendance_date: "2026-01-05" }],
  labour_contractor_profiles: [{ id: "contractor-a", organization_id: "org-a", contractor_status: "active", vendor_id: "vendor-a" }, { id: "contractor-b", organization_id: "org-b", contractor_status: "active", vendor_id: "vendor-b" }],
  vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "Vendor A" }, { id: "vendor-b", organization_id: "org-b", vendor_name: "Vendor B" }],
  labour_wage_lines: [{ id: "line-a", wage_period_id: "wage-a", labour_worker_id: "worker-a", gross_wages: 100, net_wages: 100 }],
  labour_workers: [{ id: "worker-a", organization_id: "org-a", labour_code: "A-1", worker_name: "A Worker", status: "active" }],
  labour_wage_rates: [], labour_deployments: [], labour_advance_recoveries: [], labour_advances: [],
};
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || []));
  if (table === "labour_wage_lines") result = result.map((row) => ({ ...row, labour_workers: rows.labour_workers.find((worker) => worker.id === row.labour_worker_id) || null }));
  const q = {
    select() { return q; }, eq(key, value) { result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { result = result.filter((row) => values.includes(valueAt(row, key))); return q; }, neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    is(key, value) { result = result.filter((row) => valueAt(row, key) === value); return q; }, gt(key, value) { result = result.filter((row) => valueAt(row, key) > value); return q; }, gte() { return q; }, lte() { return q; }, order() { return q; }, range() { return q; }, limit() { return q; },
    insert(payload) { state.writes.push({ table, op: "insert", payload }); result = [{ id: `${table}-new`, ...payload }]; return q; },
    update(payload) { state.writes.push({ table, op: "update", payload, filters: result.map((row) => row.id) }); return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}
const db = { from: query, rpc(name, args) { state.writes.push({ op: "rpc", name, args }); return Promise.resolve({ data: null, error: null }); } };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] })) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";

const req = (url) => new Request(url, { headers: { host: state.host, authorization: "Bearer synthetic" } });
const ctx = (id) => ({ params: Promise.resolve({ id }) });

beforeEach(() => { state.host = "a.example.test"; state.writes.length = 0; rows.labour_wage_periods[0].status = "draft"; });

describe("Labour wage organization boundaries", () => {
  it("returns only Organization A wage periods and detail lines", async () => {
    const collection = await import("../../app/api/labour/wages/route.ts");
    const detail = await import("../../app/api/labour/wages/[id]/route.ts");
    const list = await collection.GET(req("http://a.example.test/api/labour/wages"));
    expect(list.status).toBe(200);
    const listBody = await list.json();
    expect(listBody.wage_periods.map((row) => row.id)).toEqual(["wage-a"]);
    expect(JSON.stringify(listBody)).not.toContain("secret");
    expect((await detail.GET(req("http://a.example.test/api/labour/wages/wage-a"), ctx("wage-a"))).status).toBe(200);
    expect((await detail.GET(req("http://a.example.test/api/labour/wages/wage-b"), ctx("wage-b"))).status).toBe(404);
  });

  it("rejects an unknown host before returning wage data", async () => {
    state.host = "unknown.example.test";
    const collection = await import("../../app/api/labour/wages/route.ts");
    expect((await collection.GET(req("http://unknown.example.test/api/labour/wages"))).status).toBe(403);
  });

  it("updates an owned wage line through the actual PUT handler", async () => {
    const detail = await import("../../app/api/labour/wages/[id]/route.ts");
    const request = new Request("http://a.example.test/api/labour/wages/wage-a", {
      method: "PUT", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" },
      body: JSON.stringify({ lines: [{ id: "line-a", other_deductions: 10, payment_status: "paid", paid_amount: 90 }] }),
    });
    const response = await detail.PUT(request, ctx("wage-a"));
    expect(response.status).toBe(200);
    expect(state.writes).toEqual(expect.arrayContaining([
      expect.objectContaining({ table: "labour_wage_lines", op: "update", filters: ["line-a"] }),
    ]));
  });

  it("rejects a foreign wage line before mutation", async () => {
    rows.labour_workers.push({ id: "worker-b", organization_id: "org-b", labour_code: "B-1", worker_name: "B Worker", status: "active" });
    rows.labour_wage_lines.push({ id: "line-b", wage_period_id: "wage-a", labour_worker_id: "worker-b", gross_wages: 100, net_wages: 100 });
    const detail = await import("../../app/api/labour/wages/[id]/route.ts");
    const request = new Request("http://a.example.test/api/labour/wages/wage-a", {
      method: "PUT", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" },
      body: JSON.stringify({ lines: [{ id: "line-b", other_deductions: 10, payment_status: "paid", paid_amount: 90 }] }),
    });
    const response = await detail.PUT(request, ctx("wage-a"));
    expect(response.status).toBe(404);
    expect(state.writes).toEqual([]);
    rows.labour_wage_lines.pop();
  });

  it("creates a same-tenant wage period with organization-scoped parent records", async () => {
    const collection = await import("../../app/api/labour/wages/route.ts");
    const request = new Request("http://a.example.test/api/labour/wages", {
      method: "POST", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" },
      body: JSON.stringify({ organization_id: "org-a", company_id: "company-a", site_id: "site-a", month: "2026-02", contractor_profile_id: "contractor-a" }),
    });
    const response = await collection.POST(request);
    expect(response.status).toBe(200);
    const insert = state.writes.find((write) => write.table === "labour_wage_periods" && write.op === "insert");
    expect(insert.payload).toMatchObject({ organization_id: "org-a", company_id: "company-a", site_id: "site-a", contractor_profile_id: "contractor-a" });
  });

  it("rejects a foreign contractor before wage-period mutation", async () => {
    const collection = await import("../../app/api/labour/wages/route.ts");
    const request = new Request("http://a.example.test/api/labour/wages", {
      method: "POST", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" },
      body: JSON.stringify({ organization_id: "org-a", company_id: "company-a", site_id: "site-a", month: "2026-02", contractor_profile_id: "contractor-b" }),
    });
    const response = await collection.POST(request);
    expect(response.status).toBe(403);
    expect(state.writes.some((write) => write.table === "labour_wage_periods" && write.op === "insert")).toBe(false);
  });

  it("calculates an owned wage period through the organization-scoped RPC", async () => {
    const route = await import("../../app/api/labour/wages/[id]/calculate/route.ts");
    const response = await route.POST(req("http://a.example.test/api/labour/wages/wage-a"), ctx("wage-a"));
    expect(response.status).toBe(200);
    expect(state.writes.find((write) => write.op === "rpc")).toMatchObject({ name: "replace_labour_wage_lines", args: { p_organization_id: "org-a", p_wage_period_id: "wage-a" } });
  });

  it("submits an owned calculated wage period", async () => {
    rows.labour_wage_periods[0].status = "calculated";
    const route = await import("../../app/api/labour/wages/[id]/submit/route.ts");
    const response = await route.POST(req("http://a.example.test/api/labour/wages/wage-a"), ctx("wage-a"));
    expect(response.status).toBe(200);
    expect(state.writes.find((write) => write.table === "labour_wage_periods")).toMatchObject({ op: "update", payload: expect.objectContaining({ status: "submitted" }) });
  });

  it("sends back and finalizes only the owned wage period", async () => {
    rows.labour_wage_periods[0].status = "submitted";
    const sendBack = await import("../../app/api/labour/wages/[id]/send-back/route.ts");
    const sendBackResponse = await sendBack.POST(new Request("http://a.example.test/api/labour/wages/wage-a", { method: "POST", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify({ reason: "Correct the wage review." }) }), ctx("wage-a"));
    expect(sendBackResponse.status).toBe(200);
    rows.labour_wage_periods[0].status = "submitted";
    const finalize = await import("../../app/api/labour/wages/[id]/finalize/route.ts");
    const finalizeResponse = await finalize.POST(req("http://a.example.test/api/labour/wages/wage-a"), ctx("wage-a"));
    expect(finalizeResponse.status).toBe(200);
    expect(state.writes.filter((write) => write.table === "labour_wage_periods").at(-1)).toMatchObject({ payload: expect.objectContaining({ status: "finalized" }) });
  });
});
