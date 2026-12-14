import { NextResponse } from "next/server";
import { requirePlatformOwner, platformAdminClient } from "@/lib/serverPlatform";
import { loadGUserLifecycleDryRun, reconcileGUserLifecycle } from "@/lib/disposableGUserLifecycle.server";

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({}));
    if (body.reconcile === true) return NextResponse.json(await reconcileGUserLifecycle(platformAdminClient()));
    if (body.dry_run !== true) return NextResponse.json({ error: "Only dry_run or exact reconciliation is supported." }, { status: 409 });
    return NextResponse.json(await loadGUserLifecycleDryRun(platformAdminClient()));
  } catch (error: any) {
    return NextResponse.json({ dry_run: true, error: error?.message || "G User lifecycle dry run refused." }, { status: 409 });
  }
}
