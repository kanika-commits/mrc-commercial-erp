import { NextResponse } from "next/server";
import { requirePlatformOwner, platformAdminClient } from "@/lib/serverPlatform";
import { getGoogleDriveOAuthProvider } from "@/lib/googleDriveOAuthProvider";

export async function POST(request: Request) {
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({}));
    const organizationId = String(body.organization_id || "").trim();
    const accessToken = String(body.access_token || "").trim();
    const rootId = String(body.root_id || "").trim();
    const workOrdersId = String(body.work_orders_id || "").trim();
    const rootName = String(body.root_name || "").trim();
    const sharedDriveId = String(body.shared_drive_id || "").trim();
    if (!organizationId || !accessToken || !rootId || !workOrdersId || !rootName) return NextResponse.json({ error: "Organization, Picker token, root and Work Order Files selection are required." }, { status: 400 });
    const admin = platformAdminClient();
    const organization = await admin.from("organizations").select("id,status").eq("id", organizationId).eq("status", "active").maybeSingle();
    if (organization.error) throw organization.error;
    if (!organization.data) return NextResponse.json({ error: "The selected organization is not active." }, { status: 404 });
    const provider = getGoogleDriveOAuthProvider();
    const root = await provider.verifyExistingOrganizationRoot({ accessToken, rootId, organizationId, expectedName: rootName, expectedDriveId: sharedDriveId || undefined });
    if (sharedDriveId) {
      const metadata = await provider.verifyOrganizationDestination({ accessToken, rootId: sharedDriveId, destinationId: rootId, organizationId, allowUnmanaged: true });
      if (metadata.destinationId !== rootId) throw new Error("The selected root folder is not in the selected Shared Drive.");
    }
    const destination = await provider.verifyOrganizationDestination({ accessToken, rootId: root.rootId, destinationId: workOrdersId, organizationId, allowUnmanaged: true });
    return NextResponse.json({ rootId: root.rootId, rootName: root.folderName, workOrdersId: destination.destinationId });
  } catch (error: any) { return NextResponse.json({ error: error.message || "The selected Google Drive folders could not be verified." }, { status: 422 }); }
}
