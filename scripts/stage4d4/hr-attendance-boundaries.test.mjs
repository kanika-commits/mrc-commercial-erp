import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", deny: false, writes: [], roleCodes: ["super_admin"] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", slug: "a" }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }], roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [], labour_site_configurations: [], labour_organization_configurations: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [{ id: "company-a", organization_id: "org-a", company_name: "A Company", company_code: "AC", status: "active" }, { id: "company-b", organization_id: "org-b", company_name: "B Company", company_code: "BC", status: "active" }],
  sites: [{ id: "site-a", organization_id: "org-a", site_name: "A Site", site_code: "AS", status: "active" }, { id: "site-b", organization_id: "org-b", site_name: "B Site", site_code: "BS", status: "active" }],
  hr_employees: [{ id: "employee-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_code: "A-001", employee_name: "A Employee", department_id: "dept-a", designation_id: "desig-a", status: "active" }, { id: "employee-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", employee_code: "B-001", employee_name: "B Employee", status: "active" }],
  employee_employment_history: [], hr_departments: [{ id: "dept-a", organization_id: "org-a", department_name: "A Department" }], hr_designations: [{ id: "desig-a", organization_id: "org-a", designation_name: "A Designation" }],
  employee_attendance_policies: [{ id: "policy-a", organization_id: "org-a", company_id: null, site_id: "site-a", status: "active", approval_level_count: 1, approval_workflow_version: 1, lock_after_hours: 5 }],
  employee_attendance_policy_layers: [], employee_attendance_post_lock_editors: [], attendance_historical_access: [],
  employee_attendance_periods: [{ id: "period-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-11-01", status: "draft" }],
  employee_attendance: [{ id: "attendance-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_id: "employee-a", period_id: "period-a", attendance_date: "2026-11-25", status: "present" }],
  employee_attendance_daily_submissions: [{ id: "submission-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_id: "period-a", attendance_date: "2026-11-25", status: "draft", submitted_by_name: "A User" }, { id: "submission-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", period_id: "period-b", attendance_date: "2026-11-25", status: "submitted" }], employee_attendance_day_locks: [],
};
function valueAt(row, key) { return key.split(".").reduce((value, part) => value?.[part], row); }
function query(table) {
  let result = JSON.parse(JSON.stringify(rows[table] || []));
  const q = {
    select() { return q; }, eq(key, value) { result = result.filter((row) => valueAt(row, key) === value); return q; }, neq(key, value) { result = result.filter((row) => valueAt(row, key) !== value); return q; }, in(key, values) { result = result.filter((row) => values.includes(valueAt(row, key))); return q; }, not() { return q; }, is() { return q; }, gte() { return q; }, lte() { return q; }, or() { return q; }, order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); }, single() { return Promise.resolve({ data: result[0] || { id: `${table}-new`, organization_id: "org-a" }, error: null }); },
    insert(payload) { state.writes.push({ table, op: "insert", payload }); result = Array.isArray(payload) ? payload : [{ ...payload, id: `${table}-new` }]; return q; }, update(payload) { state.writes.push({ table, op: "update", payload }); return q; }, upsert(payload) { state.writes.push({ table, op: "upsert", payload }); result = Array.isArray(payload) ? payload : [{ ...payload }]; return q; }, delete() { state.writes.push({ table, op: "delete" }); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  }; return q;
}
const db = { from: query, rpc: async () => ({ data: null, error: null }) };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid"; process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
const authContext = () => ({ user: { id: "user-a", email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: state.roleCodes, permissions: [{ module_code: "*", action_code: "*", allowed: true }] });
vi.mock("@/lib/serverPermissions", () => ({
  requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : authContext()),
  loadPermissionContext: vi.fn(async () => authContext()),
  requireAnyPermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : authContext()),
  hasServerPermission: vi.fn((context) => !state.deny && context?.permissions?.some((permission) => permission.allowed !== false && (permission.module_code === "*" || permission.module_code === "hr_attendance"))),
}));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));
function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
beforeEach(() => { state.host = "a.example.test"; state.deny = false; state.writes = []; state.roleCodes = ["super_admin"]; rows.organization_memberships[0].membership_status = "active"; rows.organization_memberships[0].organization_id = "org-a"; rows.employee_attendance_periods[0] = { id: "period-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-11-01", status: "draft" }; rows.employee_attendance[0] = { id: "attendance-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_id: "employee-a", period_id: "period-a", attendance_date: "2026-11-25", status: "present" }; rows.employee_attendance_daily_submissions[0] = { id: "submission-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_id: "period-a", attendance_date: "2026-11-25", status: "draft", submitted_by_name: "A User" }; rows.employee_attendance_day_locks.length = 0; });

describe("Stage 4 HR employee attendance tenant boundaries", () => {
  it("rejects every attendance method before data access for an unknown host", async () => {
    state.host = "unknown.example.test";
    const modules = [
      [await import("../../app/api/hr/attendance/daily/route.ts"), "GET"], [await import("../../app/api/hr/attendance/daily/route.ts"), "PUT"], [await import("../../app/api/hr/attendance/monthly/route.ts"), "GET"], [await import("../../app/api/hr/attendance/policy/route.ts"), "GET"], [await import("../../app/api/hr/attendance/policy/route.ts"), "PUT"], [await import("../../app/api/hr/attendance/lookups/route.ts"), "GET"], [await import("../../app/api/hr/attendance/export/route.ts"), "GET"],
      [await import("../../app/api/hr/attendance/approval-groups/route.ts"), "GET"], [await import("../../app/api/hr/attendance/approval-groups/approve/route.ts"), "POST"], [await import("../../app/api/hr/attendance/approval-groups/send-back/route.ts"), "POST"], [await import("../../app/api/hr/attendance/approval-groups/export/route.ts"), "GET"], [await import("../../app/api/hr/attendance/approvals/route.ts"), "GET"], [await import("../../app/api/hr/attendance/day-lock/route.ts"), "POST"], [await import("../../app/api/hr/attendance/day-unlock/route.ts"), "POST"], [await import("../../app/api/hr/attendance/periods/[id]/route.ts"), "DELETE"], [await import("../../app/api/hr/attendance/periods/[id]/submit/route.ts"), "POST"], [await import("../../app/api/hr/attendance/periods/[id]/finalize/route.ts"), "POST"], [await import("../../app/api/hr/attendance/periods/[id]/reopen/route.ts"), "POST"], [await import("../../app/api/hr/attendance/periods/[id]/send-back/route.ts"), "POST"],
    ];
    for (const [module, method] of modules) {
      if (typeof module[method] !== "function") throw new Error(`Missing ${method}; exports=${Object.keys(module).join(",")}`);
      const response = await module[method](req("http://unknown.example.test/api/hr/attendance", { method, body: method === "GET" ? undefined : "{}", headers: { "content-type": "application/json" } }), { params: Promise.resolve({ id: "period-a" }) });
      expect(response.status, method).toBe(403);
    }
    expect(state.writes).toEqual([]);
  });

  it("serves only the hostname tenant for daily attendance and rejects a foreign site", async () => {
    const daily = await import("../../app/api/hr/attendance/daily/route.ts");
    const own = await daily.GET(req("http://a.example.test/api/hr/attendance/daily?company_id=company-a&site_id=site-a&date=2026-11-25"));
    const body = await own.json();
    expect(own.status).toBe(200);
    expect(body.employees.map((employee) => employee.id)).toEqual(["employee-a"]);
    expect(JSON.stringify(body)).not.toContain("B Employee");
    const monthly = await import("../../app/api/hr/attendance/monthly/route.ts");
    expect((await monthly.GET(req("http://a.example.test/api/hr/attendance/monthly?company_id=company-a&site_id=site-a&month=2026-11-01"))).status).toBe(200);
    const policy = await import("../../app/api/hr/attendance/policy/route.ts");
    expect((await policy.GET(req("http://a.example.test/api/hr/attendance/policy"))).status).toBe(200);
    const lookups = await import("../../app/api/hr/attendance/lookups/route.ts");
    expect((await lookups.GET(req("http://a.example.test/api/hr/attendance/lookups?company_id=company-a&site_id=site-a"))).status).toBe(200);
    const exportRoute = await import("../../app/api/hr/attendance/export/route.ts");
    expect((await exportRoute.GET(req("http://a.example.test/api/hr/attendance/export?company_id=company-a&site_id=site-a&month=2026-11-01"))).status).toBe(200);
    const saved = await daily.PUT(req("http://a.example.test/api/hr/attendance/daily", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ date: "2026-11-25", company_id: "company-a", site_id: "site-a", backdated_reason: "Synthetic same-tenant attendance fixture", attendance: [{ employee_id: "employee-a", status: "present", remarks: "A" }] }) }));
    expect(saved.status).toBe(200);
    expect(state.writes.find((write) => write.table === "employee_attendance" && write.op === "upsert").payload[0].organization_id).toBe("org-a");
    const policyUpdate = await policy.PUT(req("http://a.example.test/api/hr/attendance/policy", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ site_id: "site-a", approval_level_count: 1, approval_layers: [{ approver_user_id: "user-a" }], post_lock_user_ids: [], lock_after_hours: 5, status: "active" }) }));
    expect(policyUpdate.status).toBe(200);
    const before = state.writes.length;
    const foreign = await daily.GET(req("http://a.example.test/api/hr/attendance/daily?company_id=company-b&site_id=site-b&date=2026-11-25"));
    expect(foreign.status).toBe(403);
    expect(state.writes.length).toBe(before);
    rows.organization_memberships[0].membership_status = "inactive";
    expect((await daily.GET(req("http://a.example.test/api/hr/attendance/daily?company_id=company-a&site_id=site-a&date=2026-11-25"))).status).toBe(403);
    rows.organization_memberships[0].membership_status = "active";
    rows.organization_memberships[0].organization_id = "org-b";
    state.deny = false;
    expect((await daily.GET(req("http://a.example.test/api/hr/attendance/daily?company_id=company-a&site_id=site-a&date=2026-11-25"))).status).toBe(403);
    rows.organization_memberships[0].organization_id = "org-a";
    state.deny = true;
    expect((await daily.GET(req("http://a.example.test/api/hr/attendance/daily?company_id=company-a&site_id=site-a&date=2026-11-25"))).status).toBe(403);
  });

  it("runs approval-group reads/actions and approvals with only organization A submissions", async () => {
    rows.employee_attendance_daily_submissions[0].status = "submitted";
    const groups = await import("../../app/api/hr/attendance/approval-groups/route.ts");
    const listed = await groups.GET(req("http://a.example.test/api/hr/attendance/approval-groups"));
    expect(listed.status).toBe(200);
    const listedBody = await listed.json();
    expect(JSON.stringify(listedBody)).toContain("submission-a");
    expect(JSON.stringify(listedBody)).not.toContain("submission-b");

    const approve = await import("../../app/api/hr/attendance/approval-groups/approve/route.ts");
    const approved = await approve.POST(req("http://a.example.test/api/hr/attendance/approval-groups/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ daily_submission_ids: ["submission-a", "submission-b"] }) }));
    expect(approved.status).toBe(200);
    expect(state.writes.filter((write) => write.table === "employee_attendance_daily_submissions").at(-1).payload.status).toBe("approved");

    rows.employee_attendance_daily_submissions[0].status = "submitted";
    const sendBack = await import("../../app/api/hr/attendance/approval-groups/send-back/route.ts");
    const sentBack = await sendBack.POST(req("http://a.example.test/api/hr/attendance/approval-groups/send-back", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ daily_submission_ids: ["submission-a", "submission-b"], reason: "Please correct the attendance register." }) }));
    expect(sentBack.status).toBe(200);
    expect(state.writes.filter((write) => write.table === "employee_attendance_daily_submissions").at(-1).payload.status).toBe("reopened");

    rows.employee_attendance_daily_submissions[0].status = "approved";
    const exportRoute = await import("../../app/api/hr/attendance/approval-groups/export/route.ts");
    const exported = await exportRoute.GET(req("http://a.example.test/api/hr/attendance/approval-groups/export?site_id=site-a&from_date=2026-11-25&to_date=2026-11-25"));
    expect(exported.status).toBe(200);
    expect(exported.headers.get("content-type")).toContain("spreadsheetml");

    rows.employee_attendance_periods[0] = { id: "period-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-11-01", status: "submitted", current_approval_level: 1, approval_workflow_snapshot: { approval_level_count: 1, approval_layers: [{ level_sequence: 1, approver_user_id: "user-a" }] } };
    const approvals = await import("../../app/api/hr/attendance/approvals/route.ts");
    const approvalList = await approvals.GET(req("http://a.example.test/api/hr/attendance/approvals"));
    expect(approvalList.status).toBe(200);
    const approvalBody = await approvalList.json();
    expect(JSON.stringify(approvalBody)).toContain("period-a");
    expect(JSON.stringify(approvalBody)).not.toContain("period-b");
    expect(state.writes.filter((write) => write.table === "employee_attendance_daily_submissions").every((write) => write.payload.organization_id !== "org-b")).toBe(true);
  });

  it("runs day lock/unlock and every period lifecycle transition with tenant-owned records", async () => {
    const dayLock = await import("../../app/api/hr/attendance/day-lock/route.ts");
    const locked = await dayLock.POST(req("http://a.example.test/api/hr/attendance/day-lock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ company_id: "company-a", site_id: "site-a", date: "2026-11-24" }) }));
    expect(locked.status).toBe(200);
    rows.employee_attendance_day_locks.push({ id: "lock-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", attendance_date: "2026-11-24", is_locked: true });
    const dayUnlock = await import("../../app/api/hr/attendance/day-unlock/route.ts");
    const unlocked = await dayUnlock.POST(req("http://a.example.test/api/hr/attendance/day-unlock", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ company_id: "company-a", site_id: "site-a", date: "2026-11-24", reason: "Correction window is required." }) }));
    expect(unlocked.status).toBe(200);

    rows.employee_attendance_periods[0] = { id: "period-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_month: "2026-10-01", status: "draft" };
    rows.employee_attendance[0] = { id: "attendance-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", employee_id: "employee-a", period_id: "period-a", attendance_date: "2026-10-25", status: "present" };
    rows.employee_attendance_daily_submissions[0] = { id: "submission-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", period_id: "period-a", attendance_date: "2026-10-25", status: "draft" };
    const submit = await import("../../app/api/hr/attendance/periods/[id]/submit/route.ts");
    const submitted = await submit.POST(req("http://a.example.test/api/hr/attendance/periods/period-a/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ attendance_date: "2026-10-25" }) }), { params: Promise.resolve({ id: "period-a" }) });
    expect(submitted.status).toBe(200);
    expect(state.writes.some((write) => write.table === "employee_attendance_daily_submissions" && write.payload.status === "submitted")).toBe(true);

    rows.employee_attendance_periods[0] = { ...rows.employee_attendance_periods[0], status: "submitted", current_approval_level: 1, approval_workflow_snapshot: { approval_level_count: 1, approval_layers: [{ level_sequence: 1, approver_user_id: "user-a" }] } };
    const finalize = await import("../../app/api/hr/attendance/periods/[id]/finalize/route.ts");
    const finalized = await finalize.POST(req("http://a.example.test/api/hr/attendance/periods/period-a/finalize", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), { params: Promise.resolve({ id: "period-a" }) });
    expect(finalized.status).toBe(200);
    expect(state.writes.some((write) => write.table === "employee_attendance_periods" && write.payload.status === "finalized")).toBe(true);

    const reopen = await import("../../app/api/hr/attendance/periods/[id]/reopen/route.ts");
    rows.employee_attendance_periods[0] = { ...rows.employee_attendance_periods[0], status: "finalized" };
    const reopened = await reopen.POST(req("http://a.example.test/api/hr/attendance/periods/period-a/reopen", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "Reopen for an approved correction." }) }), { params: Promise.resolve({ id: "period-a" }) });
    expect(reopened.status).toBe(200);

    const sendBack = await import("../../app/api/hr/attendance/periods/[id]/send-back/route.ts");
    rows.employee_attendance_periods[0] = { ...rows.employee_attendance_periods[0], status: "submitted", current_approval_level: 1 };
    const sentBack = await sendBack.POST(req("http://a.example.test/api/hr/attendance/periods/period-a/send-back", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "Please correct the period before approval." }) }), { params: Promise.resolve({ id: "period-a" }) });
    expect(sentBack.status).toBe(200);

    state.roleCodes = ["platform_owner"];
    rows.employee_attendance_periods[0] = { ...rows.employee_attendance_periods[0], status: "draft" };
    const periodRoute = await import("../../app/api/hr/attendance/periods/[id]/route.ts");
    const beforeDelete = state.writes.length;
    const deleted = await periodRoute.DELETE(req("http://a.example.test/api/hr/attendance/periods/period-a", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "Remove duplicate attendance period." }) }), { params: Promise.resolve({ id: "period-a" }) });
    expect(deleted.status).toBe(200);
    expect(state.writes.length).toBeGreaterThan(beforeDelete);
    expect(state.writes.filter((write) => write.table === "employee_attendance_periods").at(-1).op).toBe("delete");
    expect(state.writes.filter((write) => write.payload?.organization_id === "org-b")).toEqual([]);
  });

  it("rejects foreign approval and period identifiers before mutation", async () => {
    rows.employee_attendance_daily_submissions[0].status = "submitted";
    const approve = await import("../../app/api/hr/attendance/approval-groups/approve/route.ts");
    const beforeForeign = state.writes.length;
    const foreignApproval = await approve.POST(req("http://a.example.test/api/hr/attendance/approval-groups/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ daily_submission_ids: ["submission-b"] }) }));
    expect(foreignApproval.status).toBe(200);
    expect((await foreignApproval.json()).results).toEqual([]);
    expect(state.writes.length).toBe(beforeForeign);

    rows.employee_attendance_periods.push({ id: "period-b", organization_id: "org-b", company_id: "company-b", site_id: "site-b", period_month: "2026-11-01", status: "submitted" });
    state.roleCodes = ["platform_owner"];
    const periodRoute = await import("../../app/api/hr/attendance/periods/[id]/route.ts");
    const foreignPeriod = await periodRoute.DELETE(req("http://a.example.test/api/hr/attendance/periods/period-b", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason: "Remove foreign attendance period." }) }), { params: Promise.resolve({ id: "period-b" }) });
    expect(foreignPeriod.status).toBe(404);
    expect(state.writes.length).toBe(beforeForeign);

    state.deny = true;
    const denied = await approve.POST(req("http://a.example.test/api/hr/attendance/approval-groups/approve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ daily_submission_ids: ["submission-a"] }) }));
    expect(denied.status).toBe(403);
    expect(state.writes.length).toBe(beforeForeign);
  });
});
