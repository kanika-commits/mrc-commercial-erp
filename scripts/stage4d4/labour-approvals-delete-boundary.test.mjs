import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", writes: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active" }],
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "platform_owner", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", status: "active" }],
  labour_attendance_periods: [
    { id: "period-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-01-01", originating_attendance_system: "standard", status: "draft", summary: {} },
    { id: "period-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", period_month: "2026-01-01", originating_attendance_system: "standard", status: "draft", summary: {} },
  ],
  labour_attendance: [{ id: "attendance-a", organization_id: "org-a", period_id: "period-a", company_id: "company-a", site_id: "site-a", labour_worker_id: "worker-a", attendance_date: "2026-01-01", first_half_present: true, second_half_present: true }],
  labour_wage_periods: [],
};

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let result = clone(rows[table] || []);
  const q = {
    select() { return q; },
    eq(key, value) { result = result.filter((row) => row[key] === value); return q; },
    in(key, values) { result = result.filter((row) => values.includes(row[key])); return q; },
    is(key, value) { result = result.filter((row) => row[key] === value); return q; },
    neq() { return q; }, order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || null, error: null }); },
    update(payload) { state.writes.push({ table, op: "update", payload }); return q; },
    delete() { state.writes.push({ table, op: "delete" }); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}

const db = { from: query };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  requirePermission: vi.fn(async () => ({ user: { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: ["platform_owner"], permissions: [{ module_code: "*", action_code: "*", allowed: true }] })),
}));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";

function request(body) {
  return new Request("http://a.example.test/api/labour/approvals", { method: "DELETE", headers: { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" }, body: JSON.stringify(body) });
}

beforeEach(() => { state.host = "a.example.test"; state.writes.length = 0; });

describe("Labour approval deletion boundaries", () => {
  it("deletes an owned standard attendance date register", async () => {
    const route = await import("../../app/api/labour/approvals/route.ts");
    const response = await route.DELETE(request({ mode: "standard", period_ids: ["period-a"], attendance_date: "2026-01-01", reason: "Remove duplicate attendance register." }));
    expect(response.status).toBe(200);
    expect(state.writes.some((write) => write.table === "labour_attendance" && write.op === "delete")).toBe(true);
  });

  it("rejects a foreign period before any deletion or audit side effect", async () => {
    const route = await import("../../app/api/labour/approvals/route.ts");
    const response = await route.DELETE(request({ mode: "standard", period_ids: ["period-b"], attendance_date: "2026-01-01", reason: "Reject foreign attendance deletion." }));
    expect(response.status).toBe(404);
    expect(state.writes).toEqual([]);
  });
});
