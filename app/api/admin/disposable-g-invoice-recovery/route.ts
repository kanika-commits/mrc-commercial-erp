import { NextResponse } from "next/server";
import { requirePlatformOwner, platformAdminClient } from "@/lib/serverPlatform";
import { executeGInvoiceRecovery, loadGInvoiceRecoveryPlan, reconcileGInvoiceRecovery } from "@/lib/disposableGInvoiceRecovery.server";

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({}));
    if (body.reconcile === true) return NextResponse.json(await reconcileGInvoiceRecovery(platformAdminClient()));
    const plan = await loadGInvoiceRecoveryPlan(platformAdminClient());
    if (body.dry_run === true) return NextResponse.json({ dry_run: true, plan });
    if (body.execute !== true || body.confirmation !== "RECOVER_G_INVOICE_RT G-E2E-INV-20261204-001") {
      return NextResponse.json({ error: "Exact recovery confirmation is required." }, { status: 409 });
    }
    return NextResponse.json(await executeGInvoiceRecovery(platformAdminClient(), access.user, request));
  } catch (error: any) {
    return NextResponse.json({ dry_run: true, error: error?.message || "G invoice recovery dry run refused." }, { status: 409 });
  }
}
