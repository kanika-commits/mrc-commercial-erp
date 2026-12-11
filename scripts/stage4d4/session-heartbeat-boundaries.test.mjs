import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { writes: [] };
const sessions = [
  { id: "session-a", user_id: "user-a", session_id: "session-token-a", last_seen_at: "2026-01-01T00:00:00.000Z", active_since_at: "2026-01-01T00:00:00.000Z" },
  { id: "session-b", user_id: "user-b", session_id: "session-token-b", last_seen_at: "2026-01-01T00:00:00.000Z", active_since_at: "2026-01-01T00:00:00.000Z" },
];
function clone(value) { return JSON.parse(JSON.stringify(value)); }
function query(table) {
  let result = table === "user_session_activity" ? clone(sessions) : [];
  let mutation = null;
  const q = {
    select() { return q; },
    eq(key, value) { if (mutation) mutation.filters.push({ key, value }); result = result.filter((row) => row[key] === value); return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    update(payload) { mutation = { table, op: "update", payload, filters: [] }; state.writes.push(mutation); return q; },
    single() { return Promise.resolve({ data: result[0] || null, error: null }); },
  };
  return q;
}
const db = { from: query, auth: { getUser: vi.fn(async () => ({ data: { user: { id: "user-a", email: "a@example.test", user_metadata: {} } }, error: null })) } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverAccountAccess", () => ({ loadActiveAccountContext: vi.fn(async (admin, user) => ({ user, roleCodes: ["super_admin"], permissions: [], organizations: ["org-a"], companies: [], sites: [], isGlobalAccess: false })) }));
vi.mock("@/lib/serverTenantContext", () => ({ resolveTenantContextForRequest: vi.fn(async (_admin, request) => request.headers.get("host") === "a.example.test" ? { organizationId: "org-a", membershipStatus: "active", isPlatformOwner: false, roleCodes: ["super_admin"], permissions: [] } : null) }));
function request(body) { return new Request("http://a.example.test/api/auth/session/heartbeat", { method: "POST", headers: { host: "a.example.test", authorization: "Bearer synthetic", "content-type": "application/json", "user-agent": "Mozilla/5.0 Chrome/1" }, body: JSON.stringify(body) }); }
beforeEach(() => { state.writes = []; });

describe("Session heartbeat account boundary", () => {
  it("updates only the authenticated user's own session row", async () => {
    const route = await import("../../app/api/auth/session/heartbeat/route.ts");
    const response = await route.POST(request({ session_id: "session-token-a" }));
    expect(response.status).toBe(200);
    expect(state.writes[0].filters).toEqual(expect.arrayContaining([{ key: "user_id", value: "user-a" }]));
  });

  it("rejects another user's session without a write", async () => {
    const route = await import("../../app/api/auth/session/heartbeat/route.ts");
    const response = await route.POST(request({ session_id: "session-token-b" }));
    expect(response.status).toBe(404);
    expect(state.writes).toEqual([]);
  });
});
