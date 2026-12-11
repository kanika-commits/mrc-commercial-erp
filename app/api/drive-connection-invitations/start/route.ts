import { NextResponse } from "next/server";
import { GOOGLE_OAUTH_SCOPES } from "@/lib/googleDriveOAuthProvider";
import { assertConfiguredCallback } from "@/lib/organizationDriveOAuth";
import { createOAuthState, hashOAuthSessionForHost, hashOAuthValue, OAUTH_STATE_TTL_SECONDS } from "@/lib/organizationDriveOAuth";
import { assertInvitationHost, createInvitationSession, hashDriveInvitationToken, invitationExpiry, invitationSessionCookie, invitationSessionHash } from "@/lib/organizationDriveInvitation";
import { platformAdminClient } from "@/lib/serverPlatform";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({})); const token = String(body.token || "").trim();
    if (!token) return NextResponse.json({ error: "Invitation token is required." }, { status: 400 });
    const clientId = process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID?.trim(); const redirectUri = process.env.GOOGLE_DRIVE_OAUTH_REDIRECT_URI?.trim();
    if (!clientId || !redirectUri) return NextResponse.json({ error: "Google OAuth provider setup is not configured." }, { status: 503 });
    assertConfiguredCallback(new Request(redirectUri));
    const state = createOAuthState(); const session = createInvitationSession(); const expiresAt = new Date(Date.now() + OAUTH_STATE_TTL_SECONDS * 1000).toISOString();
    const admin = platformAdminClient();
    const invitation = await admin.rpc("read_organization_drive_connection_invitation", { p_token_hash: hashDriveInvitationToken(token) });
    if (invitation.error) throw invitation.error;
    if (!invitation.data) return NextResponse.json({ error: "Invitation is invalid, expired, revoked, or already accepted." }, { status: 400 });
    await assertInvitationHost(admin, invitation.data.organization_id, request, { allowLocalhost: process.env.NODE_ENV === "test" });
    const begun = await admin.rpc("begin_organization_drive_connection_invitation", { p_token_hash: hashDriveInvitationToken(token), p_state_hash: hashOAuthValue(state), p_session_hash: invitationSessionHash(session, request), p_expires_at: expiresAt });
    if (begun.error) throw begun.error;
    if (!begun.data) return NextResponse.json({ error: "Invitation is invalid, expired, revoked, or already accepted." }, { status: 400 });
    const query = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: "code", access_type: "offline", prompt: "consent", scope: GOOGLE_OAUTH_SCOPES, state });
    const response = NextResponse.json({ authorizationUrl: `https://accounts.google.com/o/oauth2/v2/auth?${query}` });
    response.headers.set("Set-Cookie", invitationSessionCookie(session));
    return response;
  } catch (error: any) { return NextResponse.json({ error: error.message || "Could not start the invited Google Drive connection." }, { status: 503 }); }
}
