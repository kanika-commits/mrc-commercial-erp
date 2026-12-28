import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import { assertOrganizationDriveDestination, requireOrganizationDriveDestination, requireVerifiedOrganizationDrive } from "../../lib/organizationDrive.ts";
import { getServerCredentialVault } from "../../lib/serverCredentialVault.ts";

const state = { roleCodes: ["platform_owner"], rpcCalls: [], reads: 0 };
const organizations = [{ id: "org-a", name: "Organization A", status: "active" }, { id: "org-b", name: "Organization B", status: "active" }];
const configs = new Map();
function query(table) {
  let data = table === "organizations" ? organizations : [...configs.values()];
  const q = {
    select() { return q; },
    eq(key, value) { data = data.filter((row) => row[key] === value); return q; },
    order() { return q; },
    maybeSingle() { state.reads += 1; return Promise.resolve({ data: data[0] || null, error: null }); },
    then(resolve, reject) { state.reads += 1; return Promise.resolve({ data, error: null }).then(resolve, reject); },
  };
  return q;
}
const db = {
  from: query,
  rpc: async (name, args) => {
    state.rpcCalls.push({ name, args });
    if (name === "save_organization_storage_configuration") {
      configs.set(args.p_organization_id, {
        organization_id: args.p_organization_id,
        provider: args.p_provider,
        secret_ref: args.p_secret_ref,
        drive_root_id: args.p_drive_root_id,
        drive_destination_ids: args.p_drive_destination_ids,
        verification_status: "pending",
        verified_at: null,
      });
    }
    return { data: null, error: null };
  },
};
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-service";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPermissions", () => ({ loadPermissionContext: vi.fn(async () => state.roleCodes.includes("platform_owner")
  ? { user: { id: "owner", email: "owner@example.test" }, roleCodes: state.roleCodes, permissions: [] }
  : { response: new Response(JSON.stringify({ error: "Platform Owner access required." }), { status: 403 }) }) }));
vi.mock("@/lib/serverPlatform", () => ({
  platformAdminClient: vi.fn(() => db),
  requirePlatformOwner: vi.fn(async () => state.roleCodes.includes("platform_owner")
    ? { user: { id: "owner", email: "owner@example.test" }, roleCodes: state.roleCodes }
    : { response: new Response(JSON.stringify({ error: "Platform Owner access required." }), { status: 403 }) }),
}));
vi.mock("@/lib/auditEvent", () => ({ recordAuditEvent: vi.fn(async () => undefined) }));

function request(url, init = {}) {
  return new Request(url, { ...init, headers: { authorization: "Bearer synthetic", "content-type": "application/json", ...(init.headers || {}) } });
}
function json(url, body, method = "PUT") { return request(url, { method, body: JSON.stringify(body) }); }
const verified = { organization_id: "org-a", provider: "google_drive", secret_ref: "vault://google/org-a", drive_root_id: "root-a", drive_destination_ids: { invoices: "invoices-a" }, verification_status: "verified", verified_at: "2026-11-26T00:00:00Z" };

beforeEach(() => { state.roleCodes = ["platform_owner"]; state.rpcCalls = []; state.reads = 0; configs.clear(); });

describe("Stage 5 organization-specific Drive foundation", () => {
  it("derives consent availability from server-reported readiness", () => {
    const page = fs.readFileSync(new URL("../../app/admin/organization-storage/page.tsx", import.meta.url), "utf8");
    expect(page).toContain("Drive integration is not ready for consent.");
    expect(page).toContain("server-side credential vault");
    expect(page).toContain("Folders are created only after OAuth, root verification, and vault setup succeed.");
    expect(page).toContain("readiness?.integrationAvailable === true");
    expect(page).toContain("!integrationAvailable || busy");
  });
  it("allows Platform Owner organization selection but never returns the credential reference", async () => {
    configs.set("org-a", { ...verified });
    const route = await import("../../app/api/admin/organization-storage/route.ts");
    const response = await route.GET(request("http://admin.test/api/admin/organization-storage?organization_id=org-a"));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ organizationId: "org-a", configured: true, provider: "google_drive", verificationStatus: "verified", driveRootId: "root-a", readiness: { integrationAvailable: false } });
    expect(JSON.stringify(body)).not.toContain("vault://");
  });

  it("rejects non-Platform Owners before configuration reads or writes", async () => {
    state.roleCodes = ["super_admin"];
    const route = await import("../../app/api/admin/organization-storage/route.ts");
    expect((await route.GET(request("http://admin.test/api/admin/organization-storage?organization_id=org-a"))).status).toBe(403);
    expect((await route.PUT(json("http://admin.test/api/admin/organization-storage", { organization_id: "org-a", provider: "google_drive", credential_ref: "vault://bad", drive_root_id: "root-a" }))).status).toBe(403);
    expect(state.reads).toBe(0);
    expect(state.rpcCalls).toEqual([]);
  });

  it("writes an unverified configuration through the selected organization and never accepts a raw secret field", async () => {
    const route = await import("../../app/api/admin/organization-storage/route.ts");
    const response = await route.PUT(json("http://admin.test/api/admin/organization-storage", { organization_id: "org-a", provider: "google_drive" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ organizationId: "org-a", provider: "google_drive", verificationStatus: "pending" });
    expect(state.rpcCalls[0]).toMatchObject({ name: "save_organization_storage_configuration", args: { p_organization_id: "org-a", p_secret_ref: null, p_drive_root_id: null, p_drive_destination_ids: {} } });
    expect(JSON.stringify(state.rpcCalls[0])).not.toContain("raw-secret");
  });

  it("persists an existing-root mapping, reloads it, and lets invitation validation use the same organization", async () => {
    const route = await import("../../app/api/admin/organization-storage/route.ts");
    const invitations = await import("../../app/api/admin/organization-storage/invitations/route.ts");
    const response = await route.PUT(json("http://admin.test/api/admin/organization-storage", {
      organization_id: "org-a", provider: "google_drive", existing_root: true,
      drive_root_id: "shared-root", drive_destination_ids: { work_orders: "wo-files", __existing_root_name: "WO & PO" },
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ organizationId: "org-a", provider: "google_drive", driveRootId: "shared-root", verificationStatus: "pending" });
    const reload = await route.GET(request("http://admin.test/api/admin/organization-storage?organization_id=org-a"));
    expect(await reload.json()).toMatchObject({ organizationId: "org-a", provider: "google_drive", driveRootId: "shared-root", driveDestinationIds: { work_orders: "wo-files", __existing_root_name: "WO & PO" } });
    const invite = await invitations.POST(json("http://admin.test/api/admin/organization-storage/invitations", { organization_id: "org-a", email: "owner@example.test" }, "POST"));
    expect(invite.status).not.toBe(409);
  });

  it("supports explicit SiteQube-managed Drive selection without changing verification state", async () => {
    const route = await import("../../app/api/admin/organization-storage/route.ts");
    const response = await route.PUT(json("http://admin.test/api/admin/organization-storage", { organization_id: "org-b", provider: "siteqube_drive", credential_ref: "vault://siteqube/org-b", drive_root_id: "managed-root-b" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ organizationId: "org-b", provider: "siteqube_drive", verificationStatus: "pending" });
    expect(state.rpcCalls[0].args.p_organization_id).toBe("org-b");
  });

  it("rejects incomplete or inactive organization configuration before the RPC", async () => {
    const route = await import("../../app/api/admin/organization-storage/route.ts");
    expect((await route.PUT(json("http://admin.test/api/admin/organization-storage", { organization_id: "org-a", provider: "google_drive", drive_root_id: "caller-selected" }))).status).toBe(400);
    expect((await route.PUT(json("http://admin.test/api/admin/organization-storage", { organization_id: "missing", provider: "google_drive" }))).status).toBe(404);
    expect(state.rpcCalls).toEqual([]);
  });

  it("requires verified matching organization configuration before any Drive adapter destination is usable", () => {
    expect(() => requireVerifiedOrganizationDrive(null, "org-a")).toThrow(/not verified/i);
    expect(() => requireVerifiedOrganizationDrive({ ...verified, verification_status: "pending", verified_at: null }, "org-a")).toThrow(/not verified/i);
    expect(() => requireVerifiedOrganizationDrive({ ...verified, organization_id: "org-b" }, "org-a")).toThrow(/outside/i);
    const context = requireVerifiedOrganizationDrive(verified, "org-a");
    expect(requireOrganizationDriveDestination(context, "invoices")).toMatchObject({ organizationId: "org-a", destinationId: "invoices-a" });
    expect(() => requireOrganizationDriveDestination(context, "ra_bills")).toThrow(/destination/i);
    expect(() => assertOrganizationDriveDestination(context, "org-a", "caller-folder")).toThrow(/not configured/i);
    expect(assertOrganizationDriveDestination(context, "org-a", "root-a")).toBe("root-a");
  });

  it("keeps Drive unavailable until an approved server-side vault exists", () => {
    expect(() => getServerCredentialVault()).toThrow(/credential vault adapter is configured/i);
  });

  it("does not retain a shared vendor Drive root or legacy global Drive setting", () => {
    const collection = fs.readFileSync(new URL("../../app/api/vendors/route.ts", import.meta.url), "utf8");
    const detail = fs.readFileSync(new URL("../../app/api/vendors/[id]/route.ts", import.meta.url), "utf8");
    const reimbursements = fs.readFileSync(new URL("../../app/api/hr/reimbursements/_driveSync.ts", import.meta.url), "utf8");
    expect(collection).toContain('"Vendor-Documents"');
    expect(collection).not.toMatch(/VENDOR_MASTER_DRIVE_ROOT_FOLDER_ID|GOOGLE_DRIVE_VENDOR_MASTER_FOLDER_ID/);
    expect(detail).not.toMatch(/VENDOR_MASTER_DRIVE_ROOT_FOLDER_ID|1_3FCygGl8wOMS8IBEInhIkEFt-C93I-5/);
    expect(reimbursements).toContain("return false;");
    expect(reimbursements).toContain("legacy global GOOGLE_DRIVE_HR_FOLDER_ID");
  });

  it("leaves OAuth pending when provider setup is absent and never calls an external provider", async () => {
    configs.set("org-a", { ...verified, verification_status: "pending", verified_at: null });
    delete process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_DRIVE_OAUTH_REDIRECT_URI;
    const start = await import("../../app/api/admin/organization-storage/oauth/start/route.ts");
    const response = await start.POST(json("http://admin.test/api/admin/organization-storage/oauth/start", { organization_id: "org-a" }, "POST"));
    expect(response.status).toBe(503);
    expect(state.rpcCalls).toEqual([]);
    const callback = await import("../../app/api/admin/organization-storage/oauth/callback/route.ts");
    expect((await callback.GET(request("http://admin.test/api/admin/organization-storage/oauth/callback?state=s&code=c"))).status).toBe(503);
  });
});
