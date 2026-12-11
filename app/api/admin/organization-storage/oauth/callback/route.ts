import { NextResponse } from "next/server";
import { platformAdminClient } from "@/lib/serverPlatform";
import { assertConfiguredCallback, hashOAuthSessionForHost, hashOAuthValue, readOAuthSessionCookie } from "@/lib/organizationDriveOAuth";
import { GoogleProviderRequestError, getGoogleDriveOAuthProvider } from "@/lib/googleDriveOAuthProvider";
import { provisionOrganizationDriveTree } from "@/lib/organizationDrive";
import { getServerCredentialVault } from "@/lib/serverCredentialVault";
import { invitationSessionHash, readInvitationSessionCookie } from "@/lib/organizationDriveInvitation";

async function hasActiveGlobalPlatformOwner(admin: ReturnType<typeof platformAdminClient>, userId: string) {
  const assignments = await admin
    .from("user_roles")
    .select("role_id,organization_id")
    .eq("user_id", userId);
  if (assignments.error) throw assignments.error;

  const globalRoleIds = Array.from(new Set(
    (assignments.data || [])
      .filter((assignment: { organization_id?: string | null }) => assignment.organization_id == null)
      .map((assignment: { role_id?: string | null }) => assignment.role_id)
      .filter((roleId: string | null | undefined): roleId is string => Boolean(roleId)),
  ));
  if (globalRoleIds.length === 0) return false;

  const roles = await admin
    .from("roles")
    .select("id,role_code,status,organization_id")
    .in("id", globalRoleIds);
  if (roles.error) throw roles.error;

  return (roles.data || []).some((role: { id?: string; role_code?: string | null; status?: string | null; organization_id?: string | null }) =>
    role.organization_id == null &&
    role.role_code === "platform_owner" &&
    role.status === "active",
  );
}

export async function GET(request: Request) {
  const correlationId = crypto.randomUUID();
  const logProviderFailure = (error: unknown) => {
    if (error instanceof GoogleProviderRequestError) {
      console.error("[organization-drive-oauth] provider failure", { stage: error.stage, httpStatus: error.httpStatus, sanitizedErrorCategory: error.sanitizedErrorCategory, correlationId });
    }
  };
  try {
    const redirectUri = assertConfiguredCallback(request); const params = new URL(request.url).searchParams; const state = params.get("state") || ""; const code = params.get("code") || "";
    if (!state || !code) return NextResponse.json({ error: "OAuth state and code are required." }, { status: 400 });
    const cookieSession = readOAuthSessionCookie(request); const invitationSession = readInvitationSessionCookie(request);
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
      const invited = await admin.rpc("consume_organization_drive_connection_invitation", { p_state_hash: hashOAuthValue(state), p_session_hash: invitationSessionHash(invitationSession, request) });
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
    if (params.get("error")) return NextResponse.json({ error: "Google denied authorization; configuration remains pending." }, { status: 400 });
    const provider = getGoogleDriveOAuthProvider();
    let tokens;
    try { tokens = await provider.exchangeAuthorizationCode({ code, redirectUri }); } catch (error) { logProviderFailure(error); throw error; }
    if (!tokens.accessToken || !tokens.refreshToken) return NextResponse.json({ error: "Google did not return a refreshable credential; configuration remains pending." }, { status: 502 });
    const vault = getServerCredentialVault();
    let googleEmail: string | null = null;
    if (invitation) {
      const identity = await provider.getAuthorizedIdentity({ accessToken: tokens.accessToken });
      googleEmail = identity.email.toLowerCase();
      if (googleEmail !== String(invitation.invited_email).toLowerCase()) return NextResponse.json({ error: "The signed-in Google account does not match this invitation." }, { status: 403 });
    }
    const stored = invitation
      ? await vault.storeGoogleOAuthCredentialForInvitation({ invitationId: invitation.id, googleEmail: googleEmail as string, credential: tokens })
      : await vault.storeGoogleOAuthCredential({ organizationId: pending.organization_id, actorUserId: pending.oauth_actor_user_id, credential: tokens, diagnosticCorrelationId: correlationId });
    let tree;
    try {
      tree = await provisionOrganizationDriveTree({ organizationId: pending.organization_id, organizationName: organization.data.name, accessToken: tokens.accessToken, provider });
    } catch (error) {
      logProviderFailure(error);
      await vault.revoke(stored.reference, pending.organization_id).catch(() => undefined);
      throw error;
    }
    if (!stored.reference) throw new Error("Credential vault did not return an opaque reference.");
    const update = await admin.from("organization_storage_configurations").update({ secret_ref: stored.reference, drive_root_id: tree.rootId, drive_destination_ids: tree.destinationIds, verification_status: "verified", verification_error: null, verified_at: new Date().toISOString(), verified_by: pending.oauth_actor_user_id, updated_at: new Date().toISOString(), updated_by: pending.oauth_actor_user_id }).eq("organization_id", pending.organization_id).eq("provider", "google_drive").eq("verification_status", "pending").select("organization_id").maybeSingle();
    if (update.error || !update.data) { await vault.revoke(stored.reference, pending.organization_id).catch(() => undefined); throw update.error || new Error("The organization Drive configuration is no longer pending."); }
    if (invitation) {
      const accepted = await admin.rpc("accept_organization_drive_connection_invitation", { p_invitation_id: invitation.id, p_google_email: googleEmail });
      if (accepted.error) throw accepted.error;
    }
    return NextResponse.json({ organizationId: pending.organization_id, verificationStatus: "verified" });
  } catch (error: any) { return NextResponse.json({ error: error.message || "Google Drive authorization could not be completed; configuration remains pending." }, { status: 503 }); }
}
