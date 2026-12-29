import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

const state = { owner: true, csrf: true, invitation: null, providerError: null, driveError: null, vaultError: null, rpc: [], updates: [], pending: { organization_id: "org-a", oauth_actor_user_id: "owner", provider: "google_drive", drive_root_id: null, verification_status: "pending" } };
const tables = {
  organizations: [{ id: "org-a", name: "Organization A", status: "active" }],
  organization_storage_configurations: [{ organization_id: "org-a", provider: "google_drive", secret_ref: null, drive_root_id: null, drive_destination_ids: {}, verification_status: "pending", verified_at: null }],
  user_roles: [{ user_id: "owner", role_id: "platform-owner", organization_id: null }],
  roles: [{ id: "platform-owner", role_code: "platform_owner", status: "active", organization_id: null }],
  organization_memberships: [{ user_id: "owner", organization_id: "org-a", membership_status: "active" }],
};
function query(table) {
  let data = tables[table] || []; const q = {
    select() { return q; }, eq(key, value) { data = data.filter((row) => row[key] === value); return q; },
    maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
    update(payload) { state.updates.push({ table, payload }); return q; },
    in(key, values) { data = data.filter((row) => values.includes(row[key])); return q; },
    then(resolve, reject) { return Promise.resolve({ data, error: null }).then(resolve, reject); },
  }; return q;
}
const db = { from: query, rpc: async (name, args) => { state.rpc.push({ name, args }); if (name === "consume_organization_drive_oauth_state") return { data: state.csrf ? state.pending : null, error: null }; if (name === "consume_organization_drive_connection_invitation") return { data: state.invitation, error: null }; if (name === "store_organization_google_oauth_credential_for_invitation") return { data: "vault://opaque/org-a", error: null }; return { data: state.pending, error: null }; } };
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID = "synthetic-client";
process.env.GOOGLE_DRIVE_OAUTH_REDIRECT_URI = "http://admin.test/api/admin/organization-storage/oauth/callback";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ loadPermissionContext: vi.fn(async () => state.owner ? { user: { id: "owner" }, roleCodes: ["platform_owner"], permissions: [] } : { response: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) }) }));
vi.mock("@/lib/googleDriveOAuthProvider", () => ({ GOOGLE_DRIVE_SCOPE: "https://www.googleapis.com/auth/drive", GOOGLE_OAUTH_SCOPES: "openid email https://www.googleapis.com/auth/drive", getGoogleDriveOAuthProvider: vi.fn(() => ({ exchangeAuthorizationCode: vi.fn(async () => { if (state.providerError) throw new Error(state.providerError); return { accessToken: "access-secret", refreshToken: "refresh-secret", expiresAt: null }; }), getAuthorizedIdentity: vi.fn(async () => ({ email: "owner@example.test", emailVerified: true })), listFolderFiles: vi.fn(async ({ folderId }) => { if (state.driveError) throw new Error(state.driveError); return { folderId, folderUrl: "https://drive.invalid/f", folderName: folderId, files: [] }; }), createFolder: vi.fn(async ({ parentFolderId, folderName }) => ({ folderId: `${parentFolderId}/${folderName}`, folderName })), verifyOrganizationRoot: vi.fn(async ({ rootId }) => ({ rootId, destinationIds: {} })), verifyOrganizationDestination: vi.fn(async ({ destinationId }) => ({ destinationId })) })) }));
vi.mock("@/lib/serverCredentialVault", () => ({ getServerCredentialVault: vi.fn(() => ({ storeGoogleOAuthCredential: vi.fn(async ({ credential }) => { if (state.vaultError) throw new Error(state.vaultError); return { reference: "vault://opaque/org-a" }; }), storeGoogleOAuthCredentialForInvitation: vi.fn(async () => { if (state.vaultError) throw new Error(state.vaultError); return { reference: "vault://opaque/org-a" }; }), revoke: vi.fn(async () => {}) })) }));

function request(url, init = {}) { return new Request(url, { ...init, headers: { authorization: "Bearer synthetic", ...(init.headers || {}) } }); }
function startRequest() { return request("http://admin.test/api/admin/organization-storage/oauth/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ organization_id: "org-a" }) }); }
beforeEach(() => {
  state.owner = true; state.csrf = true; state.invitation = null; state.providerError = null; state.driveError = null; state.vaultError = null; state.rpc = []; state.updates = [];
  tables.user_roles = [{ user_id: "owner", role_id: "platform-owner", organization_id: null }];
  tables.roles = [{ id: "platform-owner", role_code: "platform_owner", status: "active", organization_id: null }];
  tables.organization_memberships = [{ user_id: "owner", organization_id: "org-a", membership_status: "active" }];
});

describe("Stage 5 Drive OAuth security boundary", () => {
  it("routes custom Drive validation errors through the sanitized logger", () => {
    const source = fs.readFileSync("app/api/admin/organization-storage/oauth/callback/route.ts", "utf8");
    expect(source).toContain("|| providerError?.driveValidation");
    expect(source).toContain('stage: providerError.stage || "drive_validation"');
    expect(source).toContain("driveValidation: providerError.driveValidation || null");
    expect(source).not.toContain("console.error(\"[organization-drive-oauth] provider failure\", { accessToken");
  });
  it("binds start to the selected organization and initiating host", async () => {
    const route = await import("../../app/api/admin/organization-storage/oauth/start/route.ts");
    const response = await route.POST(await startRequest());
    expect(response.status).toBe(200);
    const body = await response.json(); const authUrl = new URL(body.authorizationUrl);
    expect(authUrl.hostname).toBe("accounts.google.com"); expect(authUrl.searchParams.get("scope")).toContain("https://www.googleapis.com/auth/drive"); expect(authUrl.searchParams.get("scope")).toContain("openid"); expect(authUrl.searchParams.get("scope")).toContain("email"); expect(authUrl.searchParams.get("state")).toHaveLength(43);
    expect(response.headers.get("set-cookie")).toMatch(/HttpOnly/); expect(response.headers.get("set-cookie")).toMatch(/SameSite=Lax/);
    expect(JSON.stringify(body)).not.toContain("access-secret"); expect(JSON.stringify(body)).not.toContain("refresh-secret");
    expect(state.rpc[0].args.p_organization_id).toBe("org-a");
    expect(state.rpc[0].args.p_session_hash).not.toBe("session");
  });

  it("rejects non-owners before creating state", async () => {
    state.owner = false; const route = await import("../../app/api/admin/organization-storage/oauth/start/route.ts");
    expect((await route.POST(await startRequest())).status).toBe(403); expect(state.rpc).toEqual([]);
  });

  it("rejects callback CSRF, replay, and redirect mismatches without provider or vault use", async () => {
    const route = await import("../../app/api/admin/organization-storage/oauth/callback/route.ts");
    expect((await route.GET(request("http://admin.test/api/admin/organization-storage/oauth/callback?state=s&code=c"))).status).toBe(400);
    state.csrf = false; const replay = await route.GET(request("http://admin.test/api/admin/organization-storage/oauth/callback?state=s&code=c", { headers: { cookie: "siteqube_drive_oauth_session=session" } }));
    expect(replay.status).toBe(400); expect(state.rpc).toHaveLength(1); expect(state.updates).toEqual([]);
    const mismatch = await route.GET(request("http://evil.test/api/admin/organization-storage/oauth/callback?state=s&code=c", { headers: { cookie: "siteqube_drive_oauth_session=session" } }));
    expect(mismatch.status).toBe(503); expect(state.updates).toEqual([]);
  });

  it("does not require tenant membership from a Platform Owner administering a selected organization", async () => {
    tables.organization_memberships.length = 0;
    const route = await import("../../app/api/admin/organization-storage/oauth/callback/route.ts");
    const response = await route.GET(request("http://admin.test/api/admin/organization-storage/oauth/callback?state=s&code=c", { headers: { cookie: "siteqube_drive_oauth_session=session" } }));
    expect(response.status).toBe(200);
  });

  it("requires a global active Platform Owner role rather than a tenant role", async () => {
    tables.user_roles = [{ user_id: "owner", role_id: "tenant-owner", organization_id: "org-a" }];
    tables.roles = [{ id: "tenant-owner", role_code: "platform_owner", status: "active", organization_id: "org-a" }];
    const route = await import("../../app/api/admin/organization-storage/oauth/callback/route.ts");
    const response = await route.GET(request("http://admin.test/api/admin/organization-storage/oauth/callback?state=s&code=c", { headers: { cookie: "siteqube_drive_oauth_session=session" } }));
    expect(response.status).toBe(403);
  });

  it("completes an invitation callback without the Platform Owner cookie", async () => {
    state.invitation = { id: "inv-a", organization_id: "org-a", organization_name: "Organization A", invited_email: "owner@example.test", expires_at: new Date(Date.now() + 60_000).toISOString() };
    const route = await import("../../app/api/admin/organization-storage/oauth/callback/route.ts");
    const response = await route.GET(request("http://admin.test/api/admin/organization-storage/oauth/callback?state=s&code=c", { headers: { cookie: "siteqube_drive_invitation_session=session" } }));
    expect(response.status).toBe(200);
    expect(state.rpc.map((call) => call.name)).toContain("consume_organization_drive_connection_invitation");
    expect(state.rpc.map((call) => call.name)).toContain("accept_organization_drive_connection_invitation");
  });

  it("does not mark verified when provider exchange fails", async () => {
    state.providerError = "provider unavailable"; const route = await import("../../app/api/admin/organization-storage/oauth/callback/route.ts");
    const response = await route.GET(request("http://admin.test/api/admin/organization-storage/oauth/callback?state=s&code=c", { headers: { cookie: "siteqube_drive_oauth_session=session" } }));
    expect(response.status).toBe(503); expect(state.updates).toEqual([]);
  });

  it("does not link a credential or root when Drive metadata fails after exchange", async () => {
    state.driveError = "drive metadata unavailable"; const route = await import("../../app/api/admin/organization-storage/oauth/callback/route.ts");
    const response = await route.GET(request("http://admin.test/api/admin/organization-storage/oauth/callback?state=s&code=c", { headers: { cookie: "siteqube_drive_oauth_session=session" } }));
    expect(response.status).toBe(503); expect(state.updates).toEqual([]); expect(state.rpc.map((call) => call.name)).not.toContain("update_organization_storage_configurations");
  });

  it("does not mark verified when the approved vault is unavailable", async () => {
    state.vaultError = "vault unavailable"; const route = await import("../../app/api/admin/organization-storage/oauth/callback/route.ts");
    const response = await route.GET(request("http://admin.test/api/admin/organization-storage/oauth/callback?state=s&code=c", { headers: { cookie: "siteqube_drive_oauth_session=session" } }));
    expect(response.status).toBe(503); expect(state.updates).toEqual([]);
  });

  it("marks verified only after mocked provider root verification and vault storage", async () => {
    const route = await import("../../app/api/admin/organization-storage/oauth/callback/route.ts");
    const response = await route.GET(request("http://admin.test/api/admin/organization-storage/oauth/callback?state=s&code=c", { headers: { cookie: "siteqube_drive_oauth_session=session" } }));
    expect(response.status).toBe(200); expect(await response.json()).toMatchObject({ organizationId: "org-a", verificationStatus: "verified" });
    expect(state.updates[0]).toMatchObject({ table: "organization_storage_configurations", payload: { secret_ref: "vault://opaque/org-a", verification_status: "verified", drive_root_id: "root/SiteQube - Organization A", drive_destination_ids: { work_orders: "root/SiteQube - Organization A/Work Order Files" } } });
    expect(JSON.stringify(state.updates)).not.toContain("access-secret"); expect(JSON.stringify(state.updates)).not.toContain("refresh-secret");
  });
});
