import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", userId: "user-a", deny: false, writes: [], rpcs: [], queries: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", is_primary: true }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [], user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  labour_attendance_periods: [
    { id: "period-submit-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-10-01", status: "draft", originating_attendance_system: "standard", summary: {} },
    { id: "period-sendback-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-10-01", status: "submitted", originating_attendance_system: "standard", summary: {} },
    { id: "period-reopen-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-10-01", status: "submitted", originating_attendance_system: "standard", summary: {} },
    { id: "period-finalize-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-10-01", status: "submitted", originating_attendance_system: "standard", summary: { date_statuses: { "2026-10-01": { status: "finalized" } } } },
    { id: "period-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", period_month: "2026-10-01", status: "submitted", originating_attendance_system: "standard", summary: {} },
  ],
  labour_wage_periods: [], labour_attendance_submission_versions: [], labour_attendance: [], labour_deployments: [],
  labour_attendance_day_locks: [], labour_attendance_policies: [], labour_site_configurations: [], labour_organization_configurations: [],
  erp_audit_logs: [],
};

function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || []));
  let mutation = null;
  const trace = { table, filters: [] }; state.queries.push(trace);
  const q = {
    select() { return q; },
    eq(key, value) { trace.filters.push({ key, value }); if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => valueAt(row, key) === value); return q; },
    in(key, values) { result = result.filter((row) => values.includes(valueAt(row, key))); return q; },
    neq(key, value) { if (mutation) mutation.filters.push({ key, value, op: "neq" }); result = result.filter((row) => valueAt(row, key) !== value); return q; },
    is(key, value) { result = result.filter((row) => value === null ? valueAt(row, key) == null : valueAt(row, key) === value); return q; },
    not() { return q; }, or() { return q; }, lte() { return q; }, gte() { return q; }, lt() { return q; }, gt() { return q; },
    order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-updated` }, error: null }); },
    update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}
const db = {
  from: query,
  rpc: async (name, args) => { state.rpcs.push({ name, args }); return { data: { finalized: true, submitted: true }, error: null }; },
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: state.userId, email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["super_admin"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.userId = "user-a"; state.deny = false; state.writes = []; state.rpcs = []; state.queries = []; });

describe("Stage 4G-7E Labour attendance period boundaries", () => {
  it("runs same-tenant submit, send-back, reopen, and finalize handlers", async () => {
    const submit = await import("../../app/api/labour/attendance/periods/[id]/submit/route.ts");
    const sendBack = await import("../../app/api/labour/attendance/periods/[id]/send-back/route.ts");
    const reopen = await import("../../app/api/labour/attendance/periods/[id]/reopen/route.ts");
    const finalize = await import("../../app/api/labour/attendance/periods/[id]/finalize/route.ts");
    const submitResponse = await submit.POST(json("http://a.example.test", {}), ctx("period-submit-a")); expect(submitResponse.status).toBe(200);
    expect((await sendBack.POST(json("http://a.example.test", { reason: "Please correct the attendance entries" }), ctx("period-sendback-a"))).status).toBe(200);
    expect((await reopen.POST(json("http://a.example.test", { reason: "Reopen for a controlled correction" }), ctx("period-reopen-a"))).status).toBe(200);
    expect((await finalize.POST(json("http://a.example.test", {}), ctx("period-finalize-a"))).status).toBe(200);
    expect(state.rpcs).toEqual([{ name: "finalize_labour_attendance_period_atomic", args: expect.objectContaining({ p_period_id: "period-finalize-a" }) }]);
    const periodUpdates = state.writes.filter((write) => write.table === "labour_attendance_periods");
    expect(periodUpdates).toHaveLength(3);
    expect(periodUpdates.every((write) => write.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
  });

  it("rejects Organization B periods and invalid tenant contexts before mutation", async () => {
    const submit = await import("../../app/api/labour/attendance/periods/[id]/submit/route.ts");
    const finalize = await import("../../app/api/labour/attendance/periods/[id]/finalize/route.ts");
    const foreignResponse = await submit.POST(json("http://a.example.test", {}), ctx("period-b")); expect(foreignResponse.status).toBe(404);
    state.host = "unknown.example.test";
    expect((await finalize.POST(json("http://unknown.example.test", {}), ctx("period-finalize-a"))).status).toBe(403);
    state.host = "a.example.test"; state.userId = "user-b";
    expect((await submit.POST(json("http://a.example.test", {}), ctx("period-submit-a"))).status).toBe(403);
    state.userId = "user-a"; state.deny = true;
    expect((await submit.POST(json("http://a.example.test", {}), ctx("period-submit-a"))).status).toBe(403);
    expect(state.writes).toEqual([]);
    expect(state.rpcs).toEqual([]);
  });
});
