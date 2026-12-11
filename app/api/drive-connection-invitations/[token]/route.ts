import { NextResponse } from "next/server";
import { platformAdminClient } from "@/lib/serverPlatform";
import { assertInvitationHost, hashDriveInvitationToken } from "@/lib/organizationDriveInvitation";

export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    if (!token) return NextResponse.json({ error: "Invitation token is required." }, { status: 400 });
    const result = await platformAdminClient().rpc("read_organization_drive_connection_invitation", { p_token_hash: hashDriveInvitationToken(token) });
    if (result.error) throw result.error;
    if (!result.data) return NextResponse.json({ error: "This invitation is invalid or no longer available." }, { status: 404 });
    await assertInvitationHost(platformAdminClient(), result.data.organization_id, request, { allowLocalhost: process.env.NODE_ENV === "test" });
    return NextResponse.json({ invitation: result.data });
  } catch (error: any) { return NextResponse.json({ error: error.message || "The invitation could not be loaded." }, { status: 503 }); }
}
