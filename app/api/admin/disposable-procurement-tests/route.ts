import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { startDisposableProcurementTest, DISPOSABLE_PROCUREMENT_TEST_FLAG } from "@/lib/disposableProcurementCleanup.server";

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({}));
    const organizationId = String(body.organization_id || "").trim();
    const runId = String(body.run_id || "").trim();
    const authUserId = String(body.auth_user_id || "").trim();
    if (!organizationId || !runId || !authUserId) return NextResponse.json({ error: "organization_id, run_id, and auth_user_id are required." }, { status: 400 });
    const result = await startDisposableProcurementTest(platformAdminClient(), organizationId, runId, authUserId);
    return NextResponse.json({ ...result, status: "active", feature_flag: DISPOSABLE_PROCUREMENT_TEST_FLAG });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Disposable test setup is unavailable." }, { status: 400 });
  }
}
