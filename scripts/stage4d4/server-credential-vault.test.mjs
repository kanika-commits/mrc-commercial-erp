import { describe, expect, it, vi } from "vitest";

const calls = [];
const db = { rpc: vi.fn(async (name, args) => { calls.push({ name, args }); if (name === "store_organization_google_oauth_credential") return { data: "secret-id", error: null }; if (name === "load_organization_google_oauth_credential") return { data: { accessToken: "opaque-access", refreshToken: "opaque-refresh", expiresAt: null }, error: null }; return { data: null, error: null }; }) };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role";
process.env.SUPABASE_VAULT_RPC_ENABLED = "true";

describe("server-only organization Vault adapter", () => {
  it("uses organization-bound RPCs and never stores tokens in application tables", async () => {
    const { getServerCredentialVault } = await import("../../lib/serverCredentialVault.ts");
    const vault = getServerCredentialVault();
    expect(await vault.storeGoogleOAuthCredential({ organizationId: "org-a", actorUserId: "owner", credential: { accessToken: "access-secret", refreshToken: "refresh-secret", expiresAt: null } })).toEqual({ reference: "secret-id" });
    expect(await vault.loadGoogleOAuthCredential("secret-id", "org-a")).toMatchObject({ accessToken: "opaque-access" });
    await vault.updateGoogleOAuthCredential("secret-id", "org-a", { accessToken: "new-access", refreshToken: "refresh-secret", expiresAt: null });
    await vault.revoke("secret-id", "org-a");
    expect(calls.map((call) => call.name)).toEqual([
      "store_organization_google_oauth_credential",
      "load_organization_google_oauth_credential",
      "update_organization_google_oauth_credential",
      "revoke_organization_google_oauth_credential",
    ]);
    expect(calls.every((call) => call.args.p_organization_id === "org-a")).toBe(true);
    expect(calls.every((call) => call.name.includes("organization_google_oauth_credential"))).toBe(true);
  });

  it("reports only safe credential-store diagnostics and preserves the RPC failure", async () => {
    const originalRpc = db.rpc;
    db.rpc = vi.fn(async (name, args) => {
      calls.push({ name, args });
      return { data: null, error: { code: "42501", status: 403, message: "permission denied for vault secret" } };
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { getServerCredentialVault, CredentialStoreError } = await import("../../lib/serverCredentialVault.ts");
    const vault = getServerCredentialVault();
    await expect(vault.storeGoogleOAuthCredential({ organizationId: "org-a", actorUserId: "owner", diagnosticCorrelationId: "corr-test", credential: { accessToken: "access-secret", refreshToken: "refresh-secret", expiresAt: null } })).rejects.toBeInstanceOf(CredentialStoreError);
    const diagnostic = errorSpy.mock.calls.at(-1)?.[1];
    expect(diagnostic).toEqual({ stage: "credential_store", sqlState: "42501", httpStatus: 403, sanitizedErrorCategory: "vault_error", correlationId: "corr-test" });
    expect(JSON.stringify(diagnostic)).not.toContain("access-secret");
    expect(JSON.stringify(diagnostic)).not.toContain("refresh-secret");
    errorSpy.mockRestore();
    db.rpc = originalRpc;
  });

  it("classifies a Vault unique-key conflict without exposing its key or payload", async () => {
    db.rpc = vi.fn(async () => ({ data: null, error: { code: "23505", status: 409, message: "duplicate key value violates unique constraint secrets_name_key" } }));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { getServerCredentialVault } = await import("../../lib/serverCredentialVault.ts");
    await expect(getServerCredentialVault().storeGoogleOAuthCredential({ organizationId: "org-a", actorUserId: "owner", diagnosticCorrelationId: "corr-unique", credential: { accessToken: "access-secret", refreshToken: "refresh-secret", expiresAt: null } })).rejects.toThrow("could not be stored in Vault");
    expect(errorSpy.mock.calls.at(-1)?.[1]).toEqual({ stage: "credential_store", sqlState: "23505", httpStatus: 409, sanitizedErrorCategory: "unique_constraint_conflict", correlationId: "corr-unique" });
    expect(JSON.stringify(errorSpy.mock.calls.at(-1))).not.toContain("secrets_name_key");
    expect(JSON.stringify(errorSpy.mock.calls.at(-1))).not.toContain("access-secret");
    expect(JSON.stringify(errorSpy.mock.calls.at(-1))).not.toContain("refresh-secret");
    errorSpy.mockRestore();
  });

  it("returns distinct Vault IDs for two organization attempts", async () => {
    let attempt = 0;
    db.rpc = vi.fn(async (name, args) => {
      if (name === "store_organization_google_oauth_credential") return { data: `secret-${++attempt}`, error: null };
      return { data: null, error: null };
    });
    const { getServerCredentialVault } = await import("../../lib/serverCredentialVault.ts");
    const vault = getServerCredentialVault();
    const first = await vault.storeGoogleOAuthCredential({ organizationId: "org-a", actorUserId: "owner", credential: { accessToken: "a", refreshToken: "r", expiresAt: null } });
    const second = await vault.storeGoogleOAuthCredential({ organizationId: "org-a", actorUserId: "owner", credential: { accessToken: "a2", refreshToken: "r2", expiresAt: null } });
    expect(first.reference).not.toBe(second.reference);
    expect(calls.slice(-2).every((call) => call.args.p_organization_id === "org-a")).toBe(true);
  });
});
