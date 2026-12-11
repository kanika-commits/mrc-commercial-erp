import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", userId: "user-a", deny: false, writes: [], rpcs: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }], role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site", status: "active" }],
  labour_trades: [{ id: "trade-a", organization_id: "org-a", trade_name: "A Trade", trade_code: "AT", status: "active" }, { id: "trade-b", organization_id: "org-b", trade_name: "B Trade", trade_code: "BT", status: "active" }, { id: "trade-c", organization_id: "org-a", trade_name: "Unused A Trade", trade_code: "UAT", status: "active" }],
  labour_workers: [{ id: "worker-a", organization_id: "org-a", labour_code: "A-001", worker_name: "A Worker", status: "active", skill_level: "skilled" }],
  labour_deployments: [{ id: "deployment-a", organization_id: "org-a", labour_worker_id: "worker-a", contractor_profile_id: "contractor-a", company_id: "company-a", site_id: "site-a", work_order_id: "wo-a", manpower_work_order_id: "mwo-a", commercial_model: "daily_wage", labour_trade_id: "trade-a", trade: "A Trade", skill_level: "skilled", wage_rate: 1000, effective_from: "2025-01-01", effective_to: null, status: "active", labour_workers: { id: "worker-a", labour_code: "A-001", worker_name: "A Worker", status: "active", skill_level: "skilled" }, labour_contractor_profiles: { id: "contractor-a", contractor_code: "A-CTR", vendors: { vendor_name: "A Vendor" } }, labour_trades: { id: "trade-a", trade_name: "A Trade", trade_code: "AT" } }],
  labour_work_groups: [{ id: "team-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", group_type: "engineer_group", engineer_employee_id: "engineer-a", status: "draft", crew_name: "A Team", group_label: "A Team" }], labour_work_group_members: [],
  manpower_work_orders: [{ id: "mwo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", contractor_profile_id: "contractor-a", commercial_work_order_id: "wo-a", manpower_wo_number: "MWO-A-1", title: "A Manpower WO", status: "draft", effective_from: "2026-01-01", effective_to: null }], manpower_work_order_rates: [],
  labour_site_configurations: [], labour_site_attendance_policies: [{ organization_id: "org-a", company_id: null, site_id: "site-a", attendance_system: "site_in_engineer", status: "active", effective_to: null }],
  labour_contractor_profiles: [{ id: "contractor-a", organization_id: "org-a", vendor_id: "vendor-a", contractor_code: "A-CTR", contractor_status: "active", vendors: { vendor_name: "A Vendor" } }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", status: "active", approval_status: "approved", wo_type: "Daily Wage", wo_number: "A-WO-1" }], vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "A Vendor", status: "active" }],
  labour_attendance: [{ id: "attendance-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", labour_worker_id: "worker-a", attendance_date: "2026-01-01", status: "present", start_time: "08:00", end_time: "17:00" }],
  hr_employees: [{ id: "engineer-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", user_id: "user-a", employee_name: "A Engineer", status: "active" }], labour_site_in_engineer_assignments: [{ id: "assignment-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", site_in_date: "2026-01-01", engineer_employee_id: "engineer-a", labour_worker_id: "worker-a", deployment_id: "deployment-a", site_in_id: "sitein-a", status: "active", labour_site_ins: { id: "sitein-a", site_in_time: "08:00", status: "active" } }], labour_site_ins: [],
};
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || [])); let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { if (mutation) mutation.filters.push({ key, values }); result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; },
    is(key, value) { result = result.filter((row) => value === null ? valueAt(row, key) == null : valueAt(row, key) === value); return q; },
    not() { return q; }, or() { return q; }, lte(key, value) { result = result.filter((row) => valueAt(row, key) <= value); return q; }, gte(key, value) { result = result.filter((row) => valueAt(row, key) >= value); return q; },
    lt(key, value) { result = result.filter((row) => valueAt(row, key) < value); return q; }, gt(key, value) { result = result.filter((row) => valueAt(row, key) > value); return q; }, order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-new`, organization_id: "org-a" }, error: null }); },
    insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  }; return q;
}
const db = { from: query, rpc: async (name, args) => { state.rpcs.push({ name, args }); return { data: null, error: null }; }, storage: { from: () => ({}) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: state.userId, email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.userId = "user-a"; state.deny = false; state.writes = []; state.rpcs = []; });

describe("Stage 4G-7H Labour teams, trades, manpower and lookups", () => {
  it("runs actual tenant-scoped trade, team, manpower, work-group and lookup reads", async () => {
    const trades = await import("../../app/api/labour/trades/route.ts"); const trade = await import("../../app/api/labour/trades/[id]/route.ts");
    const teams = await import("../../app/api/labour/teams/route.ts"); const mwo = await import("../../app/api/labour/manpower-work-orders/route.ts"); const groups = await import("../../app/api/labour/work-groups/route.ts"); const lookups = await import("../../app/api/labour/lookups/route.ts");
    const list = await trades.GET(req("http://a.example.test/api/labour/trades")); const foreign = await trade.PUT(json("http://a.example.test", { trade_name: "Foreign", trade_code: "F" }, "PUT"), ctx("trade-b"));
    const listBody = await list.json(); expect(list.status).toBe(200); expect(JSON.stringify(listBody)).toContain("A Trade"); expect(JSON.stringify(listBody)).not.toContain("B Trade"); expect(foreign.status).toBe(404);
    expect((await teams.GET(req("http://a.example.test/api/labour/teams?company_id=company-a&site_id=site-a&work_date=2026-01-01"))).status).toBe(200);
    expect((await mwo.GET(req("http://a.example.test/api/labour/manpower-work-orders"))).status).toBe(200);
    expect((await groups.GET(req("http://a.example.test/api/labour/work-groups"))).status).toBe(200);
    expect((await lookups.GET(req("http://a.example.test/api/labour/lookups?purpose=labour_workspace&company_id=company-a&site_id=site-a"))).status).toBe(200);
  });
  it("creates, updates, and deletes a same-tenant trade with organization-scoped writes", async () => {
    const trades = await import("../../app/api/labour/trades/route.ts"); const trade = await import("../../app/api/labour/trades/[id]/route.ts");
    expect((await trades.POST(json("http://a.example.test", { trade_name: "New A Trade", trade_code: "NAT" }))).status).toBe(200);
    expect((await trade.PUT(json("http://a.example.test", { trade_name: "A Trade Updated", trade_code: "AT2" }, "PUT"), ctx("trade-a"))).status).toBe(200);
    expect((await trade.DELETE(req("http://a.example.test", { method: "DELETE" }), ctx("trade-c"))).status).toBe(200);
    expect(state.writes.filter((write) => write.table === "labour_trades").every((write) => write.payload?.organization_id === "org-a" || write.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
  });
  it("runs successful same-tenant team, manpower, rate, bulk-rate, and work-group mutations", async () => {
    const teams = await import("../../app/api/labour/teams/route.ts"); const team = await import("../../app/api/labour/teams/[id]/route.ts");
    const mwo = await import("../../app/api/labour/manpower-work-orders/route.ts"); const mwoDetail = await import("../../app/api/labour/manpower-work-orders/[id]/route.ts"); const rates = await import("../../app/api/labour/manpower-work-orders/[id]/rates/route.ts"); const bulk = await import("../../app/api/labour/manpower-work-orders/[id]/bulk-rate-update/route.ts"); const workerBulk = await import("../../app/api/labour/workers/bulk-wage-rates/route.ts"); const groups = await import("../../app/api/labour/work-groups/route.ts");
    expect((await teams.POST(json("http://a.example.test", { organization_id: "org-a", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", engineer_employee_id: "engineer-a", labour_worker_ids: ["worker-a"], team_name: "A Team New" }))).status).toBe(200);
    expect((await team.PATCH(json("http://a.example.test", { action: "rename", team_name: "A Team Renamed" }, "PATCH"), ctx("team-a"))).status).toBe(200);
    expect((await mwo.POST(json("http://a.example.test", { organization_id: "org-a", company_id: "company-a", site_id: "site-a", contractor_profile_id: "contractor-a", manpower_wo_number: "MWO-A-2", title: "A MWO 2", effective_from: "2026-01-01", commercial_work_order_id: "wo-a" }))).status).toBe(200);
    expect((await mwo.PATCH(json("http://a.example.test", { id: "mwo-a", action: "submit" }))).status).toBe(200);
    expect((await mwoDetail.GET(req("http://a.example.test/api/labour/manpower-work-orders/mwo-a"), ctx("mwo-a"))).status).toBe(200);
    expect((await mwoDetail.GET(req("http://a.example.test/api/labour/manpower-work-orders/mwo-b"), ctx("mwo-b"))).status).toBe(404);
    expect((await rates.POST(json("http://a.example.test", { labour_trade_id: "trade-a", daily_rate: 1100, effective_from: "2026-02-01", reason: "A rate" }), ctx("mwo-a"))).status).toBe(200);
    expect((await bulk.POST(json("http://a.example.test", { labour_trade_id: "trade-a", daily_rate: 1200, effective_from: "2026-03-01", reason: "A bulk rate", mode: "commit" }), ctx("mwo-a"))).status).toBe(200);
    expect((await workerBulk.POST(json("http://a.example.test", { labour_worker_ids: ["worker-a"], base_rate: "1300", effective_from: "2026-04-01", reason: "A worker rate update", mode: "commit" }))).status).toBe(200);
    expect((await groups.POST(json("http://a.example.test", { organization_id: "org-a", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", commercial_model: "contract_basis", commercial_work_order_id: "wo-a", contractor_profile_id: "contractor-a", member_worker_ids: ["worker-a"] }))).status).toBe(200);
    const organizationWrites = state.writes.filter((write) => ["labour_work_groups", "manpower_work_orders", "manpower_work_order_rates"].includes(write.table));
    expect(organizationWrites.some((write) => write.payload?.organization_id === "org-a")).toBe(true);
    expect(organizationWrites.filter((write) => write.payload?.organization_id).every((write) => write.payload.organization_id === "org-a")).toBe(true);
    expect(state.rpcs.find((rpc) => rpc.name === "bulk_update_labour_daily_rates_atomic")?.args).toMatchObject({ p_organization_id: "org-a" });
  });
  it("rejects membership/authorization failures before team and manpower side effects", async () => {
    const teams = await import("../../app/api/labour/teams/route.ts"); const mwo = await import("../../app/api/labour/manpower-work-orders/route.ts");
    expect((await teams.POST(json("http://a.example.test", { organization_id: "org-b", company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", engineer_employee_id: "engineer-a", labour_worker_ids: ["worker-a"] }))).status).toBe(403);
    expect(state.writes).toEqual([]);
    rows.organization_memberships[0].membership_status = "inactive";
    expect((await mwo.GET(req("http://a.example.test/api/labour/manpower-work-orders"))).status).toBe(403);
    rows.organization_memberships[0].membership_status = "active";
    state.writes = [];
    state.userId = "user-b"; expect((await teams.POST(json("http://a.example.test", { company_id: "company-a", site_id: "site-a", work_date: "2026-01-01", engineer_employee_id: "engineer-a", labour_worker_ids: ["worker-a"] }))).status).toBe(403);
    state.userId = "user-a"; state.deny = true; expect((await mwo.POST(json("http://a.example.test", { company_id: "company-a", site_id: "site-a", contractor_profile_id: "contractor-a", manpower_wo_number: "DENIED", title: "Denied", effective_from: "2026-01-01", commercial_work_order_id: "wo-a" }))).status).toBe(403);
    expect(state.writes).toEqual([]); expect(state.rpcs).toEqual([]);
  });
  it("fails closed for unknown host, denied permission, and foreign trade mutation without side effects", async () => {
    const trades = await import("../../app/api/labour/trades/route.ts"); const trade = await import("../../app/api/labour/trades/[id]/route.ts");
    state.host = "unknown.example.test"; expect((await trades.GET(req("http://unknown.example.test/api/labour/trades"))).status).toBe(403);
    state.host = "a.example.test"; expect((await trade.PUT(json("http://a.example.test", { trade_name: "Foreign", trade_code: "F" }, "PUT"), ctx("trade-b"))).status).toBe(404);
    state.deny = true; expect((await trades.POST(json("http://a.example.test", { trade_name: "Denied", trade_code: "D" }))).status).toBe(403);
    expect(state.writes).toEqual([]); expect(state.rpcs).toEqual([]);
  });
});
