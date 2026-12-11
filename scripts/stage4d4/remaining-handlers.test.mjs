import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  user: { id: "user-a", email: "a@example.test" },
  host: "unknown.local",
  db: { from: () => emptyQuery() },
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service-role-key";

function emptyQuery() {
  const query = {
    select() { return query; }, eq() { return query; }, in() { return query; },
    maybeSingle() { return Promise.resolve({ data: null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: [], error: null }).then(resolve, reject); },
  };
  return query;
}

vi.mock("@/lib/serverPermissions", () => ({
  requirePermission: vi.fn(async () => ({ user: state.user, permissions: [], roleCodes: [], organizations: [], companies: [], sites: [] })),
  requireAnyPermission: vi.fn(async () => ({ user: state.user, permissions: [], roleCodes: [], organizations: [], companies: [], sites: [] })),
  hasServerPermission: vi.fn(() => true),
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => state.db) }));

const request = (url = "http://unknown.local/") => new Request(url, { headers: { host: state.host, authorization: "Bearer synthetic" } });
const one = (id) => ({ params: Promise.resolve({ id }) });
const revision = (id, revisionId) => ({ params: Promise.resolve({ id, revisionId }) });

beforeEach(() => {
  state.host = "unknown.local";
  state.db = { from: () => emptyQuery() };
});

describe("Stage 4D-4 actual handler fail-closed batch", async () => {
  const routes = [
    ["register GET", "../../app/api/work-orders/register/route.ts", "GET", () => request()],
    ["create-lookups GET", "../../app/api/work-orders/create-lookups/route.ts", "GET", () => request()],
    ["draft GET", "../../app/api/work-orders/drafts/[id]/route.ts", "GET", () => request(), one("wo-a")],
    ["draft PATCH", "../../app/api/work-orders/drafts/[id]/route.ts", "PATCH", () => request(), one("wo-a")],
    ["draft preview GET", "../../app/api/work-orders/drafts/[id]/preview/route.ts", "GET", () => request(), one("wo-a")],
    ["revisions GET", "../../app/api/work-orders/[id]/revisions/route.ts", "GET", () => request(), one("wo-a")],
    ["revisions POST", "../../app/api/work-orders/[id]/revisions/route.ts", "POST", () => request(), one("wo-a")],
    ["revision GET", "../../app/api/work-orders/[id]/revisions/[revisionId]/route.ts", "GET", () => request(), revision("wo-a", "rev-a")],
    ["revision PATCH", "../../app/api/work-orders/[id]/revisions/[revisionId]/route.ts", "PATCH", () => request(), revision("wo-a", "rev-a")],
    ["revision POST", "../../app/api/work-orders/[id]/revisions/[revisionId]/route.ts", "POST", () => request(), revision("wo-a", "rev-a")],
    ["revision preview POST", "../../app/api/work-orders/[id]/revisions/[revisionId]/preview/route.ts", "POST", () => request(), revision("wo-a", "rev-a")],
  ];

  for (const [label, modulePath, method, makeRequest, context] of routes) {
    it(`${label} invokes the real handler and fails closed without tenant context`, async () => {
      const route = await import(modulePath);
      const body = method === "PATCH" || method === "POST" ? { body: JSON.stringify({}) } : undefined;
      const response = await route[method](new Request(makeRequest().url, { method, headers: makeRequest().headers, ...body }), context);
      expect(response.status).toBeGreaterThanOrEqual(400);
    });
  }
});
