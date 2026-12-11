import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { owner: true, sendError: false, rpc: [] };
const tables = {
  organizations: [{ id: "org-a", name: "Organization A", status: "active" }],
  organization_domains: [{ organization_id: "org-a", hostname: "tenant.example.test", status: "active", is_primary: true }],
  organization_storage_configurations: [{ organization_id: "org-a", provider: "google_drive", verification_status: "pending" }],
  organization_drive_connection_invitations: [],
};
function query(table) {
  let data = tables[table] || []; const q = {
    select() { return q; }, eq(key, value) { data = data.filter((row) => row[key] === value); return q; }, order() { return q; },
    maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
  }; return q;
}
const db = { from: query, rpc: async (name, args) => { state.rpc.push({ name, args }); if (name === "create_organization_drive_connection_invitation") return { data: { id: "inv-a", organization_id: "org-a", invited_email: args.p_invited_email, status: "pending", expires_at: args.p_expires_at, created_at: args.p_expires_at }, error: null }; return { data: null, error: null }; } };
vi.mock("@/lib/serverPlatform", () => ({ platformAdminClient: vi.fn(() => db), requirePlatformOwner: vi.fn(async () => state.owner ? { user: { id: "owner" }, roleCodes: ["platform_owner"] } : { response: new Response(JSON.stringify({ error: "Platform Owner access required." }), { status: 403 }) }) }));
vi.mock("@/lib/serverInvitationEmail", () => ({ sendDriveConnectionInvitation: vi.fn(async () => { if (state.sendError) throw new Error("No approved server-side email provider is configured for Drive invitations."); }) }));
process.env.SITEQUBE_PUBLIC_BASE_URL = "https://tenant.example.test";

function request(body) { return new Request("https://tenant.example.test/api/admin/organization-storage/invitations", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }
beforeEach(() => { state.owner = true; state.sendError = false; state.rpc = []; tables.organizations[0].status = "active"; tables.organization_storage_configurations[0].provider = "google_drive"; });

describe("organization Drive invitation route", () => {
  it("requires Platform Owner access and an active organization", async () => {
    const route = await import("../../app/api/admin/organization-storage/invitations/route.ts");
    state.owner = false; expect((await route.POST(request({ organization_id: "org-a", email: "owner@example.test" }))).status).toBe(403);
    state.owner = true; tables.organizations[0].status = "inactive"; expect((await route.POST(request({ organization_id: "org-a", email: "owner@example.test" }))).status).toBe(404);
  });

  it("requires Google mode and does not claim delivery without an approved sender", async () => {
    const route = await import("../../app/api/admin/organization-storage/invitations/route.ts");
    tables.organization_storage_configurations[0].provider = "supabase_storage";
    expect((await route.POST(request({ organization_id: "org-a", email: "owner@example.test" }))).status).toBe(409);
    tables.organization_storage_configurations[0].provider = "google_drive"; state.sendError = true;
    const response = await route.POST(request({ organization_id: "org-a", email: "owner@example.test" }));
    expect(response.status).toBe(503); expect(state.rpc[0].args.p_token_hash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("returns only safe invitation metadata after delivery succeeds", async () => {
    const route = await import("../../app/api/admin/organization-storage/invitations/route.ts");
    const response = await route.POST(request({ organization_id: "org-a", email: "owner@example.test" }));
    expect(response.status).toBe(200); const body = await response.json();
    expect(body.invitation).toMatchObject({ id: "inv-a", invitedEmail: "owner@example.test", status: "pending" });
    expect(JSON.stringify(body)).not.toContain("token");
    expect(state.rpc[0].args.p_token_hash).toMatch(/^[a-f0-9]{64}$/);
  });
});
