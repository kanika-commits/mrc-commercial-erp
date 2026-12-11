import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { createDriveInvitationToken, hashDriveInvitationToken, invitationExpiry, organizationInvitationUrl } from "@/lib/organizationDriveInvitation";
import { sendDriveConnectionInvitation } from "@/lib/serverInvitationEmail";

async function activeOrganization(admin: any, id: unknown) {
  const organizationId = String(id || "").trim();
  if (!organizationId) return { response: NextResponse.json({ error: "An organization_id is required." }, { status: 400 }) };
  const result = await admin.from("organizations").select("id,name,status").eq("id", organizationId).eq("status", "active").maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) return { response: NextResponse.json({ error: "The selected organization is not active." }, { status: 404 }) };
  return { organization: result.data };
}

function publicInvitation(row: any) {
  const expired = row.status === "pending" && new Date(row.expires_at).getTime() <= Date.now();
  return { id: row.id, organizationId: row.organization_id, invitedEmail: row.invited_email, status: expired ? "expired" : row.status, expiresAt: row.expires_at, createdAt: row.created_at, acceptedAt: row.accepted_at || null, revokedAt: row.revoked_at || null };
}

export async function GET(request: Request) {
  try {
    const access = await requirePlatformOwner(request); if ("response" in access) return access.response;
    const admin = platformAdminClient(); const selected = await activeOrganization(admin, new URL(request.url).searchParams.get("organization_id"));
    if ("response" in selected) return selected.response;
    const result = await admin.from("organization_drive_connection_invitations").select("id,organization_id,invited_email,status,expires_at,created_at,accepted_at,revoked_at").eq("organization_id", selected.organization.id).order("created_at", { ascending: false });
    if (result.error) throw result.error;
    return NextResponse.json({ invitations: (result.data || []).map(publicInvitation) });
  } catch (error: any) { return NextResponse.json({ error: error.message || "Could not load Drive invitations." }, { status: 500 }); }
}

export async function POST(request: Request) {
  try {
    const access = await requirePlatformOwner(request); if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({})); const admin = platformAdminClient();
    const selected = await activeOrganization(admin, body.organization_id); if ("response" in selected) return selected.response;
    const configuration = await admin.from("organization_storage_configurations").select("provider,verification_status").eq("organization_id", selected.organization.id).maybeSingle();
    if (configuration.error) throw configuration.error;
    if (configuration.data?.provider !== "google_drive") return NextResponse.json({ error: "Select Google Drive mode for this organization before sending an invitation." }, { status: 409 });
    const email = String(body.email || "").trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "A valid invitation email is required." }, { status: 400 });
    const token = createDriveInvitationToken(); const expiresAt = invitationExpiry(); const link = await organizationInvitationUrl(admin, selected.organization.id, token, { allowLocalhost: process.env.NODE_ENV === "test" });
    const created = await admin.rpc("create_organization_drive_connection_invitation", { p_organization_id: selected.organization.id, p_invited_email: email, p_token_hash: hashDriveInvitationToken(token), p_expires_at: expiresAt, p_actor_user_id: access.user.id });
    if (created.error) throw created.error;
    try {
      await sendDriveConnectionInvitation({ to: email, organizationName: selected.organization.name, invitationUrl: link, expiresAt });
    } catch (error) {
      try { await admin.rpc("revoke_organization_drive_connection_invitation", { p_invitation_id: created.data?.id, p_actor_user_id: access.user.id }); } catch { /* keep the delivery failure safe and non-revealing */ }
      throw error;
    }
    return NextResponse.json({ invitation: publicInvitation(created.data), delivery: "sent" });
  } catch (error: any) { return NextResponse.json({ error: error.message || "The Drive invitation could not be sent." }, { status: 503 }); }
}

export async function DELETE(request: Request) {
  try {
    const access = await requirePlatformOwner(request); if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({})); const admin = platformAdminClient();
    const selected = await activeOrganization(admin, body.organization_id); if ("response" in selected) return selected.response;
    const invitation = await admin.from("organization_drive_connection_invitations").select("id").eq("id", String(body.invitation_id || "")).eq("organization_id", selected.organization.id).maybeSingle();
    if (invitation.error) throw invitation.error;
    if (!invitation.data) return NextResponse.json({ error: "Invitation was not found for this organization." }, { status: 404 });
    const revoked = await admin.rpc("revoke_organization_drive_connection_invitation", { p_invitation_id: invitation.data.id, p_actor_user_id: access.user.id });
    if (revoked.error) throw revoked.error;
    return NextResponse.json({ invitationId: invitation.data.id, status: "revoked" });
  } catch (error: any) { return NextResponse.json({ error: error.message || "The Drive invitation could not be revoked." }, { status: 500 }); }
}
