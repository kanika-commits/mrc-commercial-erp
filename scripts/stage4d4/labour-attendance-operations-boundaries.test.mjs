import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", userId: "user-a", deny: false, writes: [], rpcs: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a", is_primary: true }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [], hr_employees: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "B Company", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site", status: "active" }, { id: "site-b", organization_id: "org-b", company_id: "company-b", site_name: "B Site", status: "active" }],
  labour_site_attendance_policies: [
    { id: "system-a", organization_id: "org-a", company_id: null, site_id: "site-a", attendance_system: "standard", status: "active", effective_to: null },
    { id: "policy-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", shift_end_time: "00:00", auto_lock_delay_hours: 0, timezone: "Asia/Kolkata", status: "active", effective_to: null },
  ],
  labour_site_configurations: [], labour_organization_configurations: [],
  labour_attendance_periods: [{ id: "period-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-01-01", contractor_profile_id: null, originating_attendance_system: "standard", status: "draft", summary: {} }],
  labour_attendance: [], labour_attendance_submission_versions: [], labour_attendance_submission_version_rows: [], labour_attendance_date_documents: [],
  labour_workers: [{ id: "worker-a", organization_id: "org-a", labour_code: "A-001", worker_name: "A Worker", status: "active" }],
  labour_deployments: [{ id: "deployment-a", organization_id: "org-a", labour_worker_id: "worker-a", contractor_profile_id: null, company_id: "company-a", site_id: "site-a", effective_from: "2025-12-01", effective_to: null, status: "active", labour_trade_id: null, labour_workers: { id: "worker-a", labour_code: "A-001", worker_name: "A Worker", status: "active" }, labour_contractor_profiles: null, labour_trades: null, work_orders: null, manpower_work_orders: null }], labour_wage_rates: [],
  attendance_historical_access: [{ id: "access-a", organization_id: "org-a", attendance_type: "labour", site_id: "site-a", company_id: "company-a", status: "open", from_date: "2026-01-01", to_date: "2026-12-31", opens_at: "2025-01-01T00:00:00.000Z", expires_at: null, closed_at: null, reason: "A historical access" }],
  labour_attendance_day_locks: [{ id: "lock-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", attendance_date: "2026-01-01", contractor_profile_id: null, is_locked: true }],
  labour_attendance_periods_b: [{ id: "period-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b" }],
};

function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || []));
  let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { if (mutation) mutation.filters.push({ key, values }); result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    neq(key, value) { if (mutation) mutation.filters.push({ key, value, op: "neq" }); result = result.filter((row) => valueAt(row, key) !== value); return q; },
    is(key, value) { result = result.filter((row) => value === null ? valueAt(row, key) == null : valueAt(row, key) === value); return q; },
    not() { return q; }, or() { return q; }, lte() { return q; }, gte() { return q; }, lt() { return q; }, gt() { return q; },
    order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-new`, organization_id: "org-a" }, error: null }); },
    insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; },
    upsert(payload) { mutation = { op: "upsert", table, payload, filters: [] }; state.writes.push(mutation); result = Array.isArray(payload) ? payload : [payload]; return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}
const db = {
  from: query,
  rpc: async (name, args) => { state.rpcs.push({ name, args }); return { data: { id: "access-new", organization_id: "org-a" }, error: null }; },
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: state.userId, email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
beforeEach(() => { state.host = "a.example.test"; state.userId = "user-a"; state.deny = false; state.writes = []; state.rpcs = []; });

describe("Stage 4G-7F Labour attendance operations", () => {
  it("reads same-tenant daily and monthly attendance through actual handlers", async () => {
    const daily = await import("../../app/api/labour/attendance/daily/route.ts");
    const monthly = await import("../../app/api/labour/attendance/monthly/route.ts");
    const dailyResponse = await daily.GET(req("http://a.example.test/api/labour/attendance/daily?organization_id=org-b&company_id=company-a&site_id=site-a&attendance_date=2026-01-01"));
    const dailyPostResponse = await daily.POST(json("http://a.example.test", { organization_id: "org-b", company_id: "company-a", site_id: "site-a", attendance_date: "2026-01-01", rows: [{ labour_worker_id: "worker-a", first_half_present: true, second_half_present: true }] }));
    const monthlyResponse = await monthly.GET(req("http://a.example.test/api/labour/attendance/monthly?organization_id=org-b&company_id=company-a&site_id=site-a&month=2026-01"));
    const monthlyPostResponse = await monthly.POST(req("http://a.example.test/api/labour/attendance/monthly?organization_id=org-b&company_id=company-a&site_id=site-a&month=2026-01"));
    const monthlyExportResponse = await monthly.PUT(req("http://a.example.test/api/labour/attendance/monthly?organization_id=org-b&company_id=company-a&site_id=site-a&month=2026-01"));
    expect(dailyResponse.status).toBe(200); expect(dailyPostResponse.status).toBe(200); expect(monthlyResponse.status).toBe(200); expect(monthlyPostResponse.status).toBe(200); expect(monthlyExportResponse.status).toBe(200);
    expect(JSON.stringify(await dailyResponse.json())).not.toContain("org-b");
    expect(JSON.stringify(await monthlyResponse.json())).not.toContain("org-b");
    const attendanceWrite = state.writes.find((write) => write.table === "labour_attendance" && write.op === "upsert");
    expect((Array.isArray(attendanceWrite.payload) ? attendanceWrite.payload[0] : attendanceWrite.payload).organization_id).toBe("org-a");
  });

  it("lists, opens, and closes same-tenant historical access with scoped RPC/write inputs", async () => {
    const route = await import("../../app/api/labour/attendance/date-access/route.ts");
    const listed = await route.GET(req("http://a.example.test/api/labour/attendance/date-access"));
    const opened = await route.POST(json("http://a.example.test", { attendance_type: "labour", site_id: "site-a", from_date: "2026-02-01", to_date: "2026-02-28", reason: "Controlled A historical correction" }));
    const closed = await route.PATCH(json("http://a.example.test", { id: "access-a", close_reason: "A correction window is complete" }));
    expect(listed.status).toBe(200); expect(opened.status).toBe(201); expect(closed.status).toBe(200);
    expect(JSON.stringify(await listed.json())).not.toContain("org-b");
    expect(state.rpcs[0]).toMatchObject({ name: "open_attendance_historical_access", args: { p_organization_id: "org-a", p_site_id: "site-a" } });
    expect(state.writes.find((write) => write.table === "attendance_historical_access").filters).toEqual(expect.arrayContaining([{ key: "organization_id", value: "org-a" }]));
  });

  it("locks and unlocks only the verified Organization A day", async () => {
    const lock = await import("../../app/api/labour/attendance/day-lock/route.ts");
    const unlock = await import("../../app/api/labour/attendance/day-unlock/route.ts");
    const locked = await lock.POST(json("http://a.example.test", { organization_id: "org-b", company_id: "company-a", site_id: "site-a", attendance_date: "2026-01-01", reason: "A lock reason" }));
    const unlocked = await unlock.POST(json("http://a.example.test", { organization_id: "org-b", company_id: "company-a", site_id: "site-a", attendance_date: "2026-01-01", reason: "A sufficiently long unlock reason" }));
    expect(locked.status).toBe(200); expect(unlocked.status).toBe(200);
    expect(state.writes.filter((write) => write.table === "labour_attendance_day_locks").every((write) => write.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
  });

  it("fails closed for foreign company/site, unknown host, mismatched user, and permission denial", async () => {
    const daily = await import("../../app/api/labour/attendance/daily/route.ts");
    const dateAccess = await import("../../app/api/labour/attendance/date-access/route.ts");
    expect((await daily.GET(req("http://a.example.test/api/labour/attendance/daily?organization_id=org-a&company_id=company-b&site_id=site-b&attendance_date=2026-01-01"))).status).toBe(403);
    state.host = "unknown.example.test";
    expect((await dateAccess.GET(req("http://unknown.example.test/api/labour/attendance/date-access"))).status).toBe(403);
    state.host = "a.example.test"; state.userId = "user-b";
    expect((await daily.GET(req("http://a.example.test/api/labour/attendance/daily?company_id=company-a&site_id=site-a&attendance_date=2026-01-01"))).status).toBe(403);
    state.userId = "user-a"; state.deny = true;
    expect((await dateAccess.POST(json("http://a.example.test", { attendance_type: "labour", site_id: "site-a", from_date: "2026-02-01", to_date: "2026-02-28", reason: "Denied A access" }))).status).toBe(403);
    expect(state.writes).toEqual([]); expect(state.rpcs).toEqual([]);
  });
});
