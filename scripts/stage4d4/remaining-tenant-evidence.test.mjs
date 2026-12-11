import { describe, expect, it, vi } from "vitest";

const state = { writes: [], host: "unknown.local" };

function query() {
  const result = [];
  const q = {
    select() { return q; }, eq() { return q; }, neq() { return q; }, in() { return q; }, is() { return q; },
    not() { return q; }, or() { return q; }, and() { return q; }, gte() { return q; }, lte() { return q; },
    gt() { return q; }, lt() { return q; }, order() { return q; }, range() { return q; }, limit() { return q; },
    ilike() { return q; }, match() { return q; }, filter() { return q; },
    insert(payload) { state.writes.push({ op: "insert", payload }); return q; },
    update(payload) { state.writes.push({ op: "update", payload }); return q; },
    upsert(payload) { state.writes.push({ op: "upsert", payload }); return q; },
    delete() { state.writes.push({ op: "delete" }); return q; },
    maybeSingle() { return Promise.resolve({ data: null, error: null }); },
    single() { return Promise.resolve({ data: null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null, count: 0 }).then(resolve, reject); },
  };
  return q;
}

const db = {
  from() { return query(); },
  rpc(name, args) { state.writes.push({ op: "rpc", name, args }); return Promise.resolve({ data: null, error: null }); },
  storage: { from() { return { upload: async () => ({ data: null, error: null }), remove: async () => ({ data: null, error: null }) }; } },
};

vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({
  requirePermission: vi.fn(async () => ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, permissions: [], roleCodes: ["super_admin"] })),
  requireAnyPermission: vi.fn(async () => ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, permissions: [], roleCodes: ["super_admin"] })),
  loadPermissionContext: vi.fn(async () => ({ user: { id: "user-a", email: "a@example.test", user_metadata: {} }, permissions: [], roleCodes: ["super_admin"] })),
  hasServerPermission: vi.fn(() => true),
}));
vi.mock("@/lib/serverTenantContext", () => ({
  resolveTenantContextForRequest: vi.fn(async (_admin, request) => request.headers.get("host") === "a.example.test" ? { organizationId: "org-a" } : null),
  resolveTenantContext: vi.fn(async () => null),
}));
vi.mock("@/lib/serverAudit", () => ({ insertErpAuditLog: vi.fn(async () => undefined) }));

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";

const cases = [
  ["admin bootstrap GET", "../../app/api/admin/bootstrap/route.ts", "GET"],
  ["client event POST", "../../app/api/audit/client-event/route.ts", "POST"],
  ["session start POST", "../../app/api/auth/session/start/route.ts", "POST"],
  ["session logout POST", "../../app/api/auth/session/logout/route.ts", "POST"],
  ["commercial lookups GET", "../../app/api/commercial/create-lookups/route.ts", "GET"],
  ["employee import execute POST", "../../app/api/hr/employee-import/execute/route.ts", "POST"],
  ["labour approvals GET", "../../app/api/labour/approvals/route.ts", "GET"],
  ["labour approvals POST", "../../app/api/labour/approvals/route.ts", "POST"],
  ["labour approvals PATCH", "../../app/api/labour/approvals/route.ts", "PATCH"],
  ["labour approvals DELETE", "../../app/api/labour/approvals/route.ts", "DELETE"],
  ["engineer daily GET", "../../app/api/labour/engineer-daily/route.ts", "GET"],
  ["engineer daily POST", "../../app/api/labour/engineer-daily/route.ts", "POST"],
  ["manpower detail GET", "../../app/api/labour/manpower-work-orders/[id]/route.ts", "GET", { id: "mwo-b" }],
  ["wages GET", "../../app/api/labour/wages/route.ts", "GET"],
  ["wages POST", "../../app/api/labour/wages/route.ts", "POST"],
  ["wage detail GET", "../../app/api/labour/wages/[id]/route.ts", "GET", { id: "wage-b" }],
  ["wage detail PUT", "../../app/api/labour/wages/[id]/route.ts", "PUT", { id: "wage-b" }],
  ["wage detail PATCH", "../../app/api/labour/wages/[id]/route.ts", "PATCH", { id: "wage-b" }],
  ["wage calculate POST", "../../app/api/labour/wages/[id]/calculate/route.ts", "POST", { id: "wage-b" }],
  ["wage finalize POST", "../../app/api/labour/wages/[id]/finalize/route.ts", "POST", { id: "wage-b" }],
  ["wage send-back POST", "../../app/api/labour/wages/[id]/send-back/route.ts", "POST", { id: "wage-b" }],
  ["wage submit POST", "../../app/api/labour/wages/[id]/submit/route.ts", "POST", { id: "wage-b" }],
  ["bulk wage rates POST", "../../app/api/labour/workers/bulk-wage-rates/route.ts", "POST"],
  ["pilot over quantity GET", "../../app/api/platform/pilot-ra-bill-over-quantity/route.ts", "GET"],
  ["labour audit GET", "../../app/api/reports/labour-audit/route.ts", "GET"],
  ["reports run GET", "../../app/api/reports/run/route.ts", "GET"],
  ["reports run POST", "../../app/api/reports/run/route.ts", "POST"],
  ["generated PDF GET", "../../app/api/work-orders/[id]/generated-pdf/route.ts", "GET", { id: "wo-b" }],
  ["work order create POST", "../../app/api/work-orders/create/route.ts", "POST"],
];

function request(method) {
  const headers = { host: state.host, authorization: "Bearer synthetic", "content-type": "application/json" };
  return new Request("http://unknown.local/api/test", { method, headers, body: method === "GET" ? undefined : JSON.stringify({}) });
}

describe("remaining Stage 4 handlers fail closed on unknown tenant", () => {
  for (const [label, modulePath, method, params] of cases) {
    it(`${label} rejects before writes`, async () => {
      state.host = "unknown.local";
      state.writes.length = 0;
      const route = await import(modulePath);
      const response = await route[method](request(method), params ? { params: Promise.resolve(params) } : undefined);
      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(state.writes).toEqual([]);
    });
  }
});
