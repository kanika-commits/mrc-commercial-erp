import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { host: "a.example.test", userId: "user-a", deny: false, writes: [], rpcs: [] };
const rows = {
  organization_domains: [{ hostname: "a.example.test", organization_id: "org-a", status: "active", is_primary: true }],
  organizations: [{ id: "org-a", slug: "a", status: "active" }, { id: "org-b", slug: "b", status: "active" }],
  profiles: [{ id: "user-a", status: "active", email: "a@example.test", full_name: "A User" }],
  organization_memberships: [{ user_id: "user-a", organization_id: "org-a", membership_status: "active", membership_type: "member" }],
  user_roles: [{ user_id: "user-a", role_id: "role-a" }],
  roles: [{ id: "role-a", role_code: "super_admin", status: "active" }],
  role_permissions: [], user_permissions: [], organization_modules: [], hr_employees: [], labour_site_configurations: [], labour_organization_configurations: [],
  user_access_assignments: [{ user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" }],
  companies: [
    { id: "company-a", organization_id: "org-a", company_name: "A Company", status: "active" },
    { id: "company-b", organization_id: "org-b", company_name: "B Company", status: "active" },
  ],
  sites: [
    { id: "site-a", organization_id: "org-a", company_id: "legacy-company", site_name: "A Site", status: "active" },
    { id: "site-b", organization_id: "org-b", company_id: "company-b", site_name: "B Site", status: "active" },
  ],
  vendors: [{ id: "vendor-a", organization_id: "org-a", vendor_name: "A Vendor", status: "active" }],
  labour_contractor_profiles: [{ id: "contractor-a", organization_id: "org-a", vendor_id: "vendor-a", contractor_status: "active" }],
  labour_trades: [{ id: "trade-a", organization_id: "org-a", trade_name: "A Trade", trade_code: "AT", status: "active" }],
  work_orders: [{ id: "wo-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", status: "active", approval_status: "approved", wo_type: "Contract Basis", start_date: "2026-01-01", end_date: null }, { id: "wo-daily-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a", status: "active", approval_status: "approved", wo_type: "Daily Wage", start_date: "2026-01-01", end_date: null }],
  work_order_vendors: [{ id: "wo-vendor-a", work_order_id: "wo-a", vendor_id: "vendor-a" }, { id: "wo-vendor-daily-a", work_order_id: "wo-daily-a", vendor_id: "vendor-a" }],
  manpower_work_orders: [], manpower_work_order_rates: [],
  labour_workers: [
    { id: "worker-a", organization_id: "org-a", labour_code: "A-001", worker_name: "A Worker", worker_type: "contractor_labour", status: "active", current_contractor_profile_id: "contractor-a", current_company_id: "company-a", current_site_id: "site-a", current_work_order_id: "wo-a", labour_trade_id: "trade-a", skill_level: "skilled" },
    { id: "worker-b", organization_id: "org-b", labour_code: "B-001", worker_name: "B Worker", worker_type: "contractor_labour", status: "active", current_company_id: "company-b", current_site_id: "site-b" },
    { id: "11111111-1111-4111-8111-111111111111", organization_id: "org-a", labour_code: "A-002", worker_name: "A Bulk Worker", worker_type: "contractor_labour", status: "active", current_company_id: "company-a", current_site_id: "site-a" },
    { id: "22222222-2222-4222-8222-222222222222", organization_id: "org-b", labour_code: "B-002", worker_name: "B Bulk Worker", worker_type: "contractor_labour", status: "active", current_company_id: "company-b", current_site_id: "site-b" },
    { id: "worker-inactive", organization_id: "org-a", labour_code: "A-003", worker_name: "Inactive A Worker", worker_type: "contractor_labour", status: "inactive", current_contractor_profile_id: "contractor-a", current_company_id: "company-a", current_site_id: "site-a", current_work_order_id: "wo-a", labour_trade_id: "trade-a", skill_level: "skilled" },
  ],
  labour_deployments: [{ id: "deployment-a", organization_id: "org-a", labour_worker_id: "worker-a", contractor_profile_id: "contractor-a", company_id: "company-a", site_id: "site-a", work_order_id: "wo-a", effective_from: "2026-01-01", effective_to: null, status: "active", commercial_model: "contract_basis", labour_trade_id: "trade-a", skill_level: "skilled", wage_type: "monthly", wage_rate: 1000 }, { id: "deployment-bulk-a", organization_id: "org-a", labour_worker_id: "11111111-1111-4111-8111-111111111111", company_id: "company-a", site_id: "site-a", effective_from: "2026-01-01", effective_to: null, status: "active" }],
  labour_attendance: [], labour_attendance_periods: [], labour_attendance_submission_versions: [], labour_attendance_submission_version_rows: [], labour_attendance_day_locks: [],
  erp_audit_logs: [],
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
    is(key, value) { if (mutation) mutation.filters.push({ key, value, op: "is" }); result = result.filter((row) => value === null ? valueAt(row, key) == null : valueAt(row, key) === value); return q; },
    not(key, op, value) { if (op === "is" && value === "null") result = result.filter((row) => valueAt(row, key) != null); return q; },
    lte(key, value) { result = result.filter((row) => valueAt(row, key) == null || valueAt(row, key) <= value); return q; },
    gte(key, value) { result = result.filter((row) => valueAt(row, key) == null || valueAt(row, key) >= value); return q; },
    lt(key, value) { result = result.filter((row) => valueAt(row, key) == null || valueAt(row, key) < value); return q; },
    gt(key, value) { result = result.filter((row) => valueAt(row, key) == null || valueAt(row, key) > value); return q; },
    or(expression) {
      const match = String(expression).match(/^(\w+)\.is\.null,\1\.gte\.(.+)$/);
      if (match) result = result.filter((row) => valueAt(row, match[1]) == null || valueAt(row, match[1]) >= match[2]);
      return q;
    },
    order() { return q; }, limit() { return q; }, range() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { id: `${table}-created`, effective_from: "2026-02-01", organization_id: "org-a" }, error: null }); },
    insert(payload) { mutation = { op: "insert", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    update(payload) { mutation = { op: "update", table, payload, filters: [] }; state.writes.push(mutation); return q; },
    delete() { mutation = { op: "delete", table, filters: [] }; state.writes.push(mutation); return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: result.length }).then(resolve, reject); },
  };
  return q;
}

const db = {
  from: query,
  rpc: async (name, args) => { state.rpcs.push({ name, args }); return { data: name === "inactivate_labour_worker_atomic" ? { closed_deployments: 1 } : "deployment-new", error: null }; },
  storage: { from: () => ({ upload: async () => ({ error: null }), remove: async () => ({ error: null }) }) },
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ requirePermission: vi.fn(async () => state.deny ? { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } : { user: { id: state.userId, email: "a@example.test", user_metadata: { full_name: "A User" } }, roleCodes: state.roleCodes, permissions: [{ module_code: "*", action_code: "*", allowed: true }] }) }));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));

function req(url, init = {}) { return new Request(url, { ...init, headers: { host: state.host, authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function json(url, body, method = "POST") { return req(url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
const ctx = (id) => ({ params: Promise.resolve({ id }) });
beforeEach(() => { state.host = "a.example.test"; state.userId = "user-a"; state.roleCodes = ["super_admin"]; state.deny = false; state.writes = []; state.rpcs = []; });

describe("Stage 4G-7D Labour status and deployment boundaries", () => {
  it("marks an Organization A worker inactive through the real status handler and RPC", async () => {
    const route = await import("../../app/api/labour/workers/[id]/status/route.ts");
    const response = await route.PATCH(json("http://a.example.test", { source: "labour_worker_detail", status: "inactive", reason: "End of assignment for synthetic A worker", effective_date: "2026-02-01" }), ctx("worker-a"));
    expect(response.status).toBe(200);
    expect(state.rpcs).toHaveLength(1);
    expect(state.rpcs[0]).toMatchObject({ name: "inactivate_labour_worker_atomic", args: { p_worker_id: "worker-a", p_organization_id: "org-a" } });
  });

  it("creates a same-tenant transfer with organization-scoped RPC and follow-up writes", async () => {
    const route = await import("../../app/api/labour/workers/[id]/deployments/route.ts");
    const response = await route.POST(json("http://a.example.test", { company_id: "company-a", site_id: "site-a", effective_from: "2026-02-01", labour_trade_id: "trade-a", contractor_profile_id: "contractor-a", work_order_id: "wo-a", manpower_work_order_id: "mwo-a", commercial_model: "contract_basis", skill_level: "skilled", wage_type: "monthly", wage_rate: "1000", deployment_reason: "Transfer for the next approved assignment" }), ctx("worker-a"));
    expect(response.status).toBe(200);
    expect(state.rpcs).toHaveLength(1);
    expect(state.rpcs[0]).toMatchObject({ name: "transfer_labour_deployment", args: { p_worker_id: "worker-a", p_organization_id: "org-a", p_company_id: "company-a", p_site_id: "site-a" } });
    expect(state.writes.filter((write) => write.table === "labour_workers").every((write) => write.filters.some((filter) => filter.key === "organization_id" && filter.value === "org-a"))).toBe(true);
  });

  it("allows only Platform Owner to reactivate an inactive worker through the new deployment path", async () => {
    const route = await import("../../app/api/labour/workers/[id]/deployments/route.ts");
    state.roleCodes = ["platform_owner"];
    const response = await route.POST(json("http://a.example.test", { company_id: "company-a", site_id: "site-a", effective_from: "2026-02-01", labour_trade_id: "trade-a", contractor_profile_id: "contractor-a", work_order_id: "wo-daily-a", commercial_model: "daily_wage", wage_type: "daily", wage_rate: "1200", deployment_reason: "Platform Owner reactivation for approved assignment" }), ctx("worker-inactive"));
    expect(response.status).toBe(200);
    expect(state.rpcs[0]).toMatchObject({ name: "reactivate_labour_deployment", args: { p_worker_id: "worker-inactive", p_organization_id: "org-a" } });
  });

  it("rejects normal-user reactivation before any mutation", async () => {
    const route = await import("../../app/api/labour/workers/[id]/deployments/route.ts");
    const response = await route.POST(json("http://a.example.test", { company_id: "company-a", site_id: "site-a", effective_from: "2026-02-01", labour_trade_id: "trade-a", contractor_profile_id: "contractor-a", work_order_id: "wo-daily-a", commercial_model: "daily_wage", wage_type: "daily", wage_rate: "1200", deployment_reason: "Normal user must not reactivate worker" }), ctx("worker-inactive"));
    expect(response.status).toBe(403);
    expect(state.rpcs).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it("passes the Labour trade to the atomic RPC for an active-worker combined save", async () => {
    const route = await import("../../app/api/labour/workers/[id]/deployments/route.ts");
    const response = await route.POST(json("http://a.example.test", { company_id: "company-a", site_id: "site-a", effective_from: "2026-02-01", labour_trade_id: "trade-a", contractor_profile_id: "contractor-a", work_order_id: "wo-daily-a", commercial_model: "daily_wage", wage_type: "daily", wage_rate: "1500", deployment_reason: "Transfer and rate revision in one auditable save", rate_change: { base_rate: "1500", effective_from: "2026-02-01", reason: "Transfer and rate revision in one auditable save" } }), ctx("worker-a"));
    expect(response.status).toBe(200);
    expect(state.rpcs[0]).toMatchObject({ name: "save_labour_manage_work_atomic", args: { p_worker_id: "worker-a", p_organization_id: "org-a", p_labour_trade_id: "trade-a", p_rate_base: 1500, p_rate_effective_from: "2026-02-01" } });
    expect(state.rpcs).toHaveLength(1);
  });

  it("rejects a duplicate deployment effective date before the RPC", async () => {
    const route = await import("../../app/api/labour/workers/[id]/deployments/route.ts");
    const response = await route.POST(json("http://a.example.test", { company_id: "company-a", site_id: "site-a", effective_from: "2026-01-01", labour_trade_id: "trade-a", contractor_profile_id: "contractor-a", work_order_id: "wo-a", manpower_work_order_id: "mwo-a", commercial_model: "contract_basis", deployment_reason: "Duplicate effective date must preserve history" }), ctx("worker-a"));
    expect(response.status).toBe(400);
    expect(state.rpcs).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it("corrects an owned deployment date with tenant-scoped read and update predicates", async () => {
    const route = await import("../../app/api/labour/workers/[id]/deployment-date-correction/route.ts");
    const response = await route.POST(json("http://a.example.test", { deployment_id: "deployment-a", corrected_effective_from: "2026-01-15", reason: "Correcting the source deployment date" }), ctx("worker-a"));
    expect(response.status).toBe(200);
    const update = state.writes.find((write) => write.table === "labour_deployments" && write.op === "update");
    expect(update.filters).toEqual(expect.arrayContaining([{ key: "organization_id", value: "org-a" }]));
  });

  it("rejects foreign IDs, foreign company/site references, unknown host, and denied access before side effects", async () => {
    const status = await import("../../app/api/labour/workers/[id]/status/route.ts");
    const deployments = await import("../../app/api/labour/workers/[id]/deployments/route.ts");
    const correction = await import("../../app/api/labour/workers/[id]/deployment-date-correction/route.ts");
    expect((await status.PATCH(json("http://a.example.test", { source: "labour_worker_detail", status: "inactive", reason: "Foreign worker attempt should fail", effective_date: "2026-02-01" }), ctx("worker-b"))).status).toBe(404);
    expect((await deployments.POST(json("http://a.example.test", { company_id: "company-b", site_id: "site-b", effective_from: "2026-02-01", labour_trade_id: "trade-a", contractor_profile_id: "contractor-a", work_order_id: "wo-a", manpower_work_order_id: "mwo-a", commercial_model: "contract_basis", deployment_reason: "Foreign company and site attempt" }), ctx("worker-a"))).status).toBe(403);
    expect((await correction.POST(json("http://a.example.test", { deployment_id: "deployment-b", corrected_effective_from: "2026-01-15", reason: "Foreign deployment attempt" }), ctx("worker-a"))).status).toBe(404);
    state.host = "unknown.example.test";
    expect((await status.PATCH(json("http://unknown.example.test", { source: "labour_worker_detail", status: "inactive", reason: "Unknown host must fail closed", effective_date: "2026-02-01" }), ctx("worker-a"))).status).toBe(403);
    state.host = "a.example.test"; state.deny = true;
    expect((await deployments.POST(json("http://a.example.test", { company_id: "company-a", site_id: "site-a", effective_from: "2026-02-01", labour_trade_id: "trade-a", contractor_profile_id: "contractor-a", work_order_id: "wo-a", manpower_work_order_id: "mwo-a", commercial_model: "contract_basis", deployment_reason: "Permission denial must fail before writes" }), ctx("worker-a"))).status).toBe(403);
    expect(state.rpcs).toEqual([]);
    expect(state.writes).toEqual([]);
  });

  it("binds bulk worker preview/delete to the verified hostname organization", async () => {
    const preview = await import("../../app/api/labour/workers/bulk-delete/preview/route.ts");
    const sameTenant = await preview.POST(json("http://a.example.test", { labour_worker_ids: ["11111111-1111-4111-8111-111111111111"] }));
    expect(sameTenant.status).toBe(200);
    expect((await sameTenant.json()).rows[0].labour_worker_id).toBe("11111111-1111-4111-8111-111111111111");
    const before = { writes: state.writes.length, rpcs: state.rpcs.length };
    const foreign = await preview.POST(json("http://a.example.test", { labour_worker_ids: ["22222222-2222-4222-8222-222222222222"] }));
    expect(foreign.status).toBe(200);
    expect((await foreign.json()).rows[0].safe).toBe(false);
    expect(state.writes.length).toBe(before.writes);
    expect(state.rpcs.length).toBe(before.rpcs);

    const bulkDelete = await import("../../app/api/labour/workers/bulk-delete/route.ts");
    const deleted = await bulkDelete.POST(json("http://a.example.test", { labour_worker_ids: ["11111111-1111-4111-8111-111111111111"], reason: "Delete only after verified tenant checks" }));
    expect(deleted.status).toBe(200);
    expect(state.rpcs.at(-1)).toMatchObject({ name: "bulk_hard_delete_labour_workers_atomic", args: { p_organization_id: "org-a", p_worker_ids: ["11111111-1111-4111-8111-111111111111"] } });

    state.host = "unknown.example.test";
    const denied = await bulkDelete.POST(json("http://unknown.example.test", { labour_worker_ids: ["11111111-1111-4111-8111-111111111111"], reason: "Delete only after verified tenant checks" }));
    expect(denied.status).toBe(403);
    expect(state.rpcs).toHaveLength(before.rpcs + 1);
  });

  it("binds bulk status preview and commit to the verified organization", async () => {
    const route = await import("../../app/api/labour/workers/bulk-status/route.ts");
    const payload = { labour_worker_ids: ["11111111-1111-4111-8111-111111111111"], status: "inactive", effective_date: "2026-12-01", reason: "Synthetic tenant A status transition" };
    const preview = await route.POST(json("http://a.example.test", payload));
    expect(preview.status).toBe(200);
    expect((await preview.json()).rows[0].labour_worker_id).toBe("11111111-1111-4111-8111-111111111111");
    expect(state.rpcs).toEqual([]);

    const committed = await route.POST(json("http://a.example.test", { ...payload, mode: "commit" }));
    expect(committed.status).toBe(200);
    expect(state.rpcs.at(-1)).toMatchObject({ name: "inactivate_labour_worker_atomic", args: { p_worker_id: "11111111-1111-4111-8111-111111111111", p_organization_id: "org-a" } });
    const before = { writes: state.writes.length, rpcs: state.rpcs.length };
    const foreign = await route.POST(json("http://a.example.test", { ...payload, labour_worker_ids: ["22222222-2222-4222-8222-222222222222"], mode: "commit" }));
    expect(foreign.status).toBe(400);
    expect(state.writes.length).toBe(before.writes);
    expect(state.rpcs.length).toBe(before.rpcs);
    state.host = "unknown.example.test";
    expect((await route.POST(json("http://unknown.example.test", payload))).status).toBe(403);
  });
});
