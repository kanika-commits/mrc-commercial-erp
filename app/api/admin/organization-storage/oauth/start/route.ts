import { NextResponse } from "next/server";
import { loadOrganizationStorageConfig } from "@/lib/platformOrganizationStorage";
import { GOOGLE_OAUTH_SCOPES } from "@/lib/googleDriveOAuthProvider";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { createOAuthState, hashOAuthSessionForHost, hashOAuthValue, oauthSessionCookie, OAUTH_STATE_TTL_SECONDS } from "@/lib/organizationDriveOAuth";

export async function POST(request: Request) {
  try {
    const access = await requirePlatformOwner(request); if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({})); const organizationId = String(body.organization_id || "").trim();
    if (!organizationId) return NextResponse.json({ error: "An organization_id is required." }, { status: 400 });
    const admin = platformAdminClient();
    const organization = await admin.from("organizations").select("id,status").eq("id", organizationId).eq("status", "active").maybeSingle();
    if (organization.error) throw organization.error;
    if (!organization.data) return NextResponse.json({ error: "The selected organization is not active." }, { status: 404 });
    const config = await loadOrganizationStorageConfig(admin, organizationId);
    if (!config || config.provider !== "google_drive") return NextResponse.json({ error: "Select Google account connection mode before starting OAuth." }, { status: 409 });
    // Client ID and redirect URI are non-secret provider configuration. The
    // provider exchange and vault remain injected interfaces, never fake success.
    if (!process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID || !process.env.GOOGLE_DRIVE_OAUTH_REDIRECT_URI) {
      return NextResponse.json({ error: "Google OAuth provider setup is not configured; the organization remains pending." }, { status: 503 });
    }
    const state = createOAuthState(); const session = state; const expiresAt = new Date(Date.now() + OAUTH_STATE_TTL_SECONDS * 1000).toISOString();
    const begun = await admin.rpc("begin_organization_drive_oauth", { p_organization_id: organizationId, p_actor_user_id: access.user.id, p_state_hash: hashOAuthValue(state), p_session_hash: hashOAuthSessionForHost(session, request), p_expires_at: expiresAt });
    if (begun.error) throw begun.error;
    const query = new URLSearchParams({ client_id: process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID, redirect_uri: process.env.GOOGLE_DRIVE_OAUTH_REDIRECT_URI, response_type: "code", access_type: "offline", prompt: "consent", scope: GOOGLE_OAUTH_SCOPES, state });
    const response = NextResponse.json({ organizationId, authorizationUrl: `https://accounts.google.com/o/oauth2/v2/auth?${query}`, expiresAt });
    response.headers.set("Set-Cookie", oauthSessionCookie(session, request));
    return response;
  } catch (error: any) { return NextResponse.json({ error: error.message || "Could not start Google Drive connection." }, { status: 500 }); }
}
