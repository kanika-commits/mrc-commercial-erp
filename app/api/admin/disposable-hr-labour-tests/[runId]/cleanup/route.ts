import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { executeHrLabourCleanup } from "@/lib/disposableHrLabourCleanup.server";

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request, context: { params: Promise<{ runId: string }> }) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const { runId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const organizationIds = Array.isArray(body.organization_ids) ? body.organization_ids.map(String).filter(Boolean) : [];
    const authUserIds = Array.isArray(body.auth_user_ids) ? body.auth_user_ids.map(String).filter(Boolean) : [];
    const dryRun = body.dry_run === true;
    if (!organizationIds.length || runId !== String(body.run_id || runId)) return NextResponse.json({ error: "Exact organization IDs and run ID are required." }, { status: 400 });
    return NextResponse.json(await executeHrLabourCleanup(platformAdminClient(), runId, organizationIds, authUserIds, dryRun));
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Disposable HR/Labour cleanup is incomplete; retry is required." }, { status: 409 });
  }
}
