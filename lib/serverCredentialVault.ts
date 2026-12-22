export type GoogleOAuthCredential = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string | null;
};

export type ServerCredentialVault = {
  storeGoogleOAuthCredential(input: { organizationId: string; actorUserId: string; credential: GoogleOAuthCredential; diagnosticCorrelationId?: string }): Promise<{ reference: string }>;
  storeGoogleOAuthCredentialForInvitation(input: { invitationId: string; googleEmail: string; credential: GoogleOAuthCredential; attemptHash: string }): Promise<{ reference: string }>;
  loadGoogleOAuthCredential(reference: string, organizationId: string): Promise<GoogleOAuthCredential>;
  updateGoogleOAuthCredential(reference: string, organizationId: string, credential: GoogleOAuthCredential): Promise<void>;
  revoke(reference: string, organizationId: string): Promise<void>;
};

export class CredentialStoreError extends Error {
  readonly stage = "credential_store" as const;
  readonly sqlState: string | null;
  readonly httpStatus: number | null;
  readonly sanitizedErrorCategory: string;
  readonly correlationId: string;

  constructor(input: { sqlState?: unknown; httpStatus?: unknown; message?: unknown; correlationId?: string }) {
    super("The organization OAuth credential could not be stored in Vault.");
    this.name = "CredentialStoreError";
    this.sqlState = typeof input.sqlState === "string" && /^[0-9A-Z]{5}$/.test(input.sqlState) ? input.sqlState : null;
    this.httpStatus = typeof input.httpStatus === "number" && Number.isInteger(input.httpStatus) ? input.httpStatus : null;
    const message = typeof input.message === "string" ? input.message.toLowerCase() : "";
    this.sanitizedErrorCategory = input.sqlState === "23505" ? "unique_constraint_conflict"
      : message.includes("platform owner") ? "platform_owner_denied"
      : message.includes("not active") ? "organization_inactive"
      : message.includes("vault") ? "vault_error"
      : message.includes("permission") || message.includes("privilege") ? "insufficient_privilege"
      : message.includes("secret reference") ? "invalid_secret_reference"
      : message.includes("credential") ? "invalid_credential"
      : "rpc_error";
    this.correlationId = input.correlationId || crypto.randomUUID();
  }
}

function requireVaultRpcEnabled() {
  if (process.env.SUPABASE_VAULT_RPC_ENABLED !== "true") {
    throw new Error("No approved server-side credential vault adapter is configured.");
  }
}

function vaultClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) throw new Error("Server-side Supabase credentials are not configured.");
  return createClient(url, serviceRoleKey);
}

function readCredential(value: unknown): GoogleOAuthCredential {
  if (!value || typeof value !== "object") throw new Error("Vault returned no OAuth credential.");
  const credential = value as Record<string, unknown>;
  if (typeof credential.accessToken !== "string" || typeof credential.refreshToken !== "string") {
    throw new Error("Vault returned an incomplete OAuth credential.");
  }
  return {
    accessToken: credential.accessToken,
    refreshToken: credential.refreshToken,
    expiresAt: typeof credential.expiresAt === "string" ? credential.expiresAt : null,
  };
}

function createSupabaseVaultAdapter(): ServerCredentialVault {
  return {
    async storeGoogleOAuthCredential({ organizationId, actorUserId, credential, diagnosticCorrelationId }) {
      requireVaultRpcEnabled();
      const { data, error } = await vaultClient().rpc("store_organization_google_oauth_credential", {
        p_organization_id: organizationId,
        p_actor_user_id: actorUserId,
        p_credential: credential,
      });
      if (error) {
        const providerError = error as typeof error & { status?: unknown };
        const diagnostic = new CredentialStoreError({ sqlState: providerError.code, httpStatus: providerError.status, message: providerError.message, correlationId: diagnosticCorrelationId });
        console.error("[organization-drive-oauth] credential store failure", { stage: diagnostic.stage, sqlState: diagnostic.sqlState, httpStatus: diagnostic.httpStatus, sanitizedErrorCategory: diagnostic.sanitizedErrorCategory, correlationId: diagnostic.correlationId });
        throw diagnostic;
      }
      if (typeof data !== "string" || !data) throw new Error("Vault did not return an opaque secret reference.");
      return { reference: data };
    },
    async loadGoogleOAuthCredential(reference, organizationId) {
      requireVaultRpcEnabled();
      const { data, error } = await vaultClient().rpc("load_organization_google_oauth_credential", { p_organization_id: organizationId, p_secret_ref: reference });
      if (error) throw new Error("The organization OAuth credential could not be loaded from Vault.");
      return readCredential(data);
    },
    async storeGoogleOAuthCredentialForInvitation({ invitationId, googleEmail, credential, attemptHash }) {
      requireVaultRpcEnabled();
      const { data, error } = await vaultClient().rpc("store_organization_google_oauth_credential_for_invitation", { p_invitation_id: invitationId, p_google_email: googleEmail, p_credential: credential, p_attempt_hash: attemptHash });
      if (error) throw new Error("The invited organization OAuth credential could not be stored in Vault.");
      if (typeof data !== "string" || !data) throw new Error("Vault did not return an opaque secret reference.");
      return { reference: data };
    },
    async updateGoogleOAuthCredential(reference, organizationId, credential) {
      requireVaultRpcEnabled();
      const { error } = await vaultClient().rpc("update_organization_google_oauth_credential", { p_organization_id: organizationId, p_secret_ref: reference, p_credential: credential });
      if (error) throw new Error("The organization OAuth credential could not be refreshed in Vault.");
    },
    async revoke(reference, organizationId) {
      requireVaultRpcEnabled();
      const { error } = await vaultClient().rpc("revoke_organization_google_oauth_credential", { p_organization_id: organizationId, p_secret_ref: reference });
      if (error) throw new Error("The organization OAuth credential could not be revoked from Vault.");
    },
  };
}

export function getServerCredentialVault(): ServerCredentialVault {
  requireVaultRpcEnabled();
  return createSupabaseVaultAdapter();
}
import { createClient } from "@supabase/supabase-js";
