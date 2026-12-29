import { NextResponse } from "next/server";
import { platformAdminClient } from "@/lib/serverPlatform";
import { assertConfiguredCallback, hashOAuthSessionForHost, hashOAuthValue, readOAuthSessionCookie } from "@/lib/organizationDriveOAuth";
import { getGoogleDriveOAuthProvider } from "@/lib/googleDriveOAuthProvider";
import { provisionExistingOrganizationDriveTree, provisionOrganizationDriveTree } from "@/lib/organizationDrive";
import { loadOrganizationStorageConfig } from "@/lib/platformOrganizationStorage";
import { getServerCredentialVault } from "@/lib/serverCredentialVault";
import { invitationSessionHash, readInvitationSessionCookie } from "@/lib/organizationDriveInvitation";

async function hasActiveGlobalPlatformOwner(admin: ReturnType<typeof platformAdminClient>, userId: string) {
  const assignments = await admin
    .from("user_roles")
    .select("role_id")
    .eq("user_id", userId);
  if (assignments.error) throw assignments.error;

  const globalRoleIds = Array.from(new Set(
    (assignments.data || [])
      .map((assignment: { role_id?: string | null }) => assignment.role_id)
      .filter((roleId: string | null | undefined): roleId is string => Boolean(roleId)),
  ));
  if (globalRoleIds.length === 0) return false;

  const roles = await admin
    .from("roles")
    .select("id,role_code,status")
    .in("id", globalRoleIds);
  if (roles.error) throw roles.error;

  return (roles.data || []).some((role: { id?: string; role_code?: string | null; status?: string | null }) =>
    role.role_code === "platform_owner" &&
    role.status === "active",
  );
}

async function recoverInvitation(admin: ReturnType<typeof platformAdminClient>, invitationId: string, attemptHash: string) {
  try {
    await admin.rpc("recover_organization_drive_connection_invitation", { p_invitation_id: invitationId, p_attempt_hash: attemptHash });
  } catch {
    // Preserve the original provider/configuration failure while leaving a
    // sanitized recovery path in the server logs if the reset itself fails.
    console.error("[organization-drive-oauth] invitation recovery failed", { invitationId });
  }
}

async function cleanupUnlinkedSecret(admin: ReturnType<typeof platformAdminClient>, invitationId: string, attemptHash: string, reference: string) {
  const result = await admin.rpc("cleanup_unlinked_organization_drive_secret", { p_invitation_id: invitationId, p_attempt_hash: attemptHash, p_secret_ref: reference });
  if (result.error) console.error("[organization-drive-oauth] unlinked secret cleanup failed", { invitationId });
}

export async function GET(request: Request) {
  const correlationId = crypto.randomUUID();
  const logProviderFailure = (error: unknown) => {
    const providerError = error as { name?: string; stage?: string; httpStatus?: number; sanitizedErrorCategory?: string; driveResourceId?: string; driveValidation?: unknown } | null;
    if ((providerError?.name === "GoogleProviderRequestError" && providerError.stage) || providerError?.driveValidation) {
      console.error("[organization-drive-oauth] provider failure", { stage: providerError.stage || "drive_validation", httpStatus: providerError.httpStatus || null, sanitizedErrorCategory: providerError.sanitizedErrorCategory || "validation_error", driveResourceId: providerError.driveResourceId || null, driveValidation: providerError.driveValidation || null, correlationId });
    }
    if ((error as any)?.driveCheck) {
      console.error("[organization-drive-oauth] drive metadata check failed", { check: (error as any).driveCheck, correlationId });
    }
  };
  const logCredentialFailure = (error: unknown) => {
    const credentialError = error as { name?: string; stage?: string; sqlState?: string | null; httpStatus?: number | null; sanitizedErrorCategory?: string; correlationId?: string } | null;
    if (credentialError?.name === "CredentialStoreError") {
      console.error("[organization-drive-oauth] credential failure", {
        stage: credentialError.stage || "credential_store",
        sqlState: credentialError.sqlState || null,
        httpStatus: credentialError.httpStatus || null,
        sanitizedErrorCategory: credentialError.sanitizedErrorCategory || "vault_error",
        correlationId,
      });
    }
  };
  try {
    const redirectUri = assertConfiguredCallback(request); const params = new URL(request.url).searchParams; const state = params.get("state") || ""; const code = params.get("code") || "";
    if (params.get("error")) {
      const deniedSession = readInvitationSessionCookie(request);
      if (deniedSession && state) await platformAdminClient().rpc("recover_organization_drive_connection_invitation_attempt", { p_attempt_hash: invitationSessionHash(deniedSession, request), p_state_hash: hashOAuthValue(state) });
      return NextResponse.json({ error: "Google denied authorization; the invitation remains available for retry." }, { status: 400 });
    }
    if (!state || !code) return NextResponse.json({ error: "OAuth state and code are required." }, { status: 400 });
    const cookieSession = readOAuthSessionCookie(request); const invitationSession = readInvitationSessionCookie(request);
    const invitationAttemptHash = invitationSession ? invitationSessionHash(invitationSession, request) : null;
    // The state is only a server-stored CSRF token. It is not a substitute for
    // the initiating session cookie; accepting it alone would let a callback
    // bypass the session binding. Invitation callbacks use their own cookie.
    const session = cookieSession;
    const admin = platformAdminClient();
    const consumed = session
      ? await admin.rpc("consume_organization_drive_oauth_state", { p_state_hash: hashOAuthValue(state), p_session_hash: hashOAuthSessionForHost(session, request) })
      : { data: null, error: null };
    if (consumed.error) throw consumed.error;
    let pending = consumed.data; let invitation: any = null;
    if (!pending) {
      if (!invitationSession) return NextResponse.json({ error: "OAuth state is invalid, expired, mismatched, or already used." }, { status: 400 });
      const invited = await admin.rpc("consume_organization_drive_connection_invitation", { p_state_hash: hashOAuthValue(state), p_session_hash: invitationAttemptHash });
      if (invited.error) throw invited.error;
      invitation = invited.data;
      if (!invitation?.id || !invitation.organization_id) return NextResponse.json({ error: "OAuth invitation state is invalid, expired, mismatched, or already used." }, { status: 400 });
      pending = { organization_id: invitation.organization_id, invited_email: invitation.invited_email, invitation_id: invitation.id };
    }
    if (!pending?.organization_id || (!invitation && (!pending.oauth_actor_user_id || pending.provider !== "google_drive"))) return NextResponse.json({ error: "OAuth state is invalid, expired, mismatched, or already used." }, { status: 400 });
    const isOwner = invitation ? false : await hasActiveGlobalPlatformOwner(admin, pending.oauth_actor_user_id);
    const organization = await admin.from("organizations").select("name,status").eq("id", pending.organization_id).maybeSingle();
    if (organization.error) throw organization.error;
    if (!invitation && !isOwner) return NextResponse.json({ error: "Platform Owner authorization is no longer active." }, { status: 403 });
    if (organization.data?.status !== "active") return NextResponse.json({ error: "The selected organization is no longer active." }, { status: 403 });
    const provider = getGoogleDriveOAuthProvider();
    let tokens;
    try { tokens = await provider.exchangeAuthorizationCode({ code, redirectUri }); } catch (error) {
      logProviderFailure(error);
      if (invitation) await recoverInvitation(admin, invitation.id, invitationAttemptHash as string);
      throw error;
    }
    if (!tokens.accessToken || !tokens.refreshToken) {
      if (invitation) await recoverInvitation(admin, invitation.id, invitationAttemptHash as string);
      return NextResponse.json({ error: "Google did not return a refreshable credential; configuration remains pending." }, { status: 502 });
    }
    console.info("[organization-drive-oauth] token granted scope", { correlationId, grantedScope: tokens.grantedScope || "unknown", requestedScope: "https://www.googleapis.com/auth/drive" });
    let vault: ReturnType<typeof getServerCredentialVault>;
    try {
      vault = getServerCredentialVault();
    } catch (error) {
      logCredentialFailure(error);
      throw error;
    }
    let googleEmail: string | null = null;
    if (invitation) {
      let identity;
      try {
        identity = await provider.getAuthorizedIdentity({ accessToken: tokens.accessToken });
      } catch (error) {
        logProviderFailure(error);
        await recoverInvitation(admin, invitation.id, invitationAttemptHash as string);
        throw error;
      }
      googleEmail = identity.email.toLowerCase();
      if (googleEmail !== String(invitation.invited_email).toLowerCase()) {
        await recoverInvitation(admin, invitation.id, invitationAttemptHash as string);
        return NextResponse.json({ error: "The signed-in Google account does not match this invitation." }, { status: 403 });
      }
    }
    let stored;
    try {
      stored = invitation
        ? await vault.storeGoogleOAuthCredentialForInvitation({ invitationId: invitation.id, googleEmail: googleEmail as string, credential: tokens, attemptHash: invitationAttemptHash as string })
        : await vault.storeGoogleOAuthCredential({ organizationId: pending.organization_id, actorUserId: pending.oauth_actor_user_id, credential: tokens, diagnosticCorrelationId: correlationId });
    } catch (error) {
      logCredentialFailure(error);
      if (invitation) await recoverInvitation(admin, invitation.id, invitationAttemptHash as string);
      throw error;
    }
    const pendingConfig = await loadOrganizationStorageConfig(admin, pending.organization_id);
    const usesExistingRoot = Boolean(
      pendingConfig?.provider === "google_drive" &&
      pendingConfig.verification_status === "pending" &&
      pendingConfig.drive_root_id &&
      Object.keys(pendingConfig.drive_destination_ids || {}).length > 0,
    );
    if (usesExistingRoot) console.info("[organization-drive-oauth] pending existing-root mapping", { correlationId, organizationId: pending.organization_id, rootId: pendingConfig!.drive_root_id, workOrdersId: pendingConfig!.drive_destination_ids?.work_orders || null, sharedDriveId: pendingConfig!.drive_destination_ids?.__shared_drive_id || null });
    let tree;
    try {
      tree = usesExistingRoot
        ? await provisionExistingOrganizationDriveTree({
          organizationId: pending.organization_id,
          rootId: pendingConfig!.drive_root_id!,
          rootName: String(pendingConfig!.drive_destination_ids?.__existing_root_name || organization.data.name),
          destinationIds: Object.fromEntries(Object.entries(pendingConfig!.drive_destination_ids || {}).filter(([key]) => key !== "__existing_root_name")),
          accessToken: tokens.accessToken,
          provider,
        })
        : await provisionOrganizationDriveTree({ organizationId: pending.organization_id, organizationName: organization.data.name, accessToken: tokens.accessToken, provider });
    } catch (error) {
      logProviderFailure(error);
      if (invitation) {
        await cleanupUnlinkedSecret(admin, invitation.id, invitationAttemptHash as string, stored.reference);
        await recoverInvitation(admin, invitation.id, invitationAttemptHash as string);
      } else await vault.revoke(stored.reference, pending.organization_id).catch(() => undefined);
      throw error;
    }
    if (!stored.reference) throw new Error("Credential vault did not return an opaque reference.");
    if (invitation) {
      const completed = await admin.rpc("complete_organization_drive_connection_invitation", { p_invitation_id: invitation.id, p_attempt_hash: invitationAttemptHash, p_google_email: googleEmail, p_secret_ref: stored.reference, p_root_id: tree.rootId, p_destination_ids: tree.destinationIds, p_actor_user_id: invitation.created_by || null });
      if (completed.error) {
        // The response may be uncertain after a network interruption. Leave
        // the attempt intact for reconciliation instead of deleting a secret
        // or resetting a transaction that may have committed.
        console.error("[organization-drive-oauth] completion outcome uncertain", { invitationId: invitation.id });
        throw completed.error;
      }
    } else {
      const update = await admin.from("organization_storage_configurations").update({ secret_ref: stored.reference, drive_root_id: tree.rootId, drive_destination_ids: tree.destinationIds, verification_status: "verified", verification_error: null, verified_at: new Date().toISOString(), verified_by: pending.oauth_actor_user_id, updated_at: new Date().toISOString(), updated_by: pending.oauth_actor_user_id }).eq("organization_id", pending.organization_id).eq("provider", "google_drive").eq("verification_status", "pending").select("organization_id").maybeSingle();
      if (update.error || !update.data) throw update.error || new Error("The organization Drive configuration is no longer pending.");
    }
    return NextResponse.json({ organizationId: pending.organization_id, verificationStatus: "verified" });
  } catch (error: any) {
    logProviderFailure(error);
    logCredentialFailure(error);
    const check = String(error?.driveCheck || "").trim();
    if (check || (error as any)?.name === "GoogleProviderRequestError") {
      const target = new URL("/admin/organization-storage", request.url);
      target.searchParams.set("drive_error", check ? `metadata_${check}` : "provider_error");
      target.searchParams.set("correlation", correlationId);
      return NextResponse.redirect(target, 303);
    }
    return NextResponse.json({ error: error.message || "Google Drive authorization could not be completed; configuration remains pending." }, { status: 503 });
  }
}
