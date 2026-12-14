import { NextResponse } from "next/server";
import { requirePlatformOwner, platformAdminClient } from "@/lib/serverPlatform";
import { executeGRABillRecovery, loadGRABillRecoveryPlan } from "@/lib/disposableGRABillRecovery.server";

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({}));
    if (body.execute === true) {
      if (body.confirmation !== "RECOVER_G_RA_BILL_2b2aac5c-e6da-4ef7-ae9e-d69b7b0629a7") return NextResponse.json({ error: "Exact recovery confirmation is required." }, { status: 409 });
      return NextResponse.json(await executeGRABillRecovery(platformAdminClient(), access.user, request));
    }
    if (body.dry_run !== true) return NextResponse.json({ error: "Only dry_run or approved exact execution is supported." }, { status: 409 });
    return NextResponse.json(await loadGRABillRecoveryPlan(platformAdminClient()));
  } catch (error: any) {
    return NextResponse.json({ dry_run: true, error: error?.message || "G RA Bill recovery dry run refused." }, { status: 409 });
  }
}
