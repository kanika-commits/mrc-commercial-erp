import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { buildDisposableProcurementCleanupPlan } from "@/lib/disposableOrganizationTestLifecycle";
import { executeDisposableProcurementCleanup, loadDisposableProcurementCleanupSnapshot } from "@/lib/disposableProcurementCleanup.server";
import { loadHrLabourCleanupSnapshot } from "@/lib/disposableHrLabourCleanup.server";

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request, context: { params: Promise<{ runId: string }> }) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const { runId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const organizationId = String(body.organization_id || "").trim();
    const submittedRunId = String(body.run_id || runId || "").trim();
    if (!organizationId || submittedRunId !== runId) return NextResponse.json({ error: "An exact organization and run ID are required." }, { status: 400 });
    if (body.dry_run === true) {
      const snapshot = await loadDisposableProcurementCleanupSnapshot(platformAdminClient(), organizationId, runId);
      const hrLabourSnapshot = await loadHrLabourCleanupSnapshot(platformAdminClient(), runId, [organizationId], snapshot.authUserId ? [snapshot.authUserId] : []);
      const combinedSnapshot = { ...snapshot, hrLabourSnapshot };
      try {
        const plan = buildDisposableProcurementCleanupPlan(snapshot);
        return NextResponse.json({ dry_run: true, organizationId, runId, snapshot: combinedSnapshot, hrLabourSnapshot, preserved: snapshot.preservedRecords, plan });
      } catch (error: any) {
        // Keep the guard fail-closed, but return the read-only evidence needed
        // to diagnose the exact blocker without exposing a cleanup action.
        return NextResponse.json({
          dry_run: true,
          organizationId,
          runId,
          error: error?.message || "Disposable cleanup dry run refused.",
          snapshot: combinedSnapshot,
          hrLabourSnapshot,
          preserved: snapshot.preservedRecords,
          plan: [],
        }, { status: 409 });
      }
    }
    const result = await executeDisposableProcurementCleanup(platformAdminClient(), organizationId, runId);
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Disposable test cleanup is incomplete; retry is required." }, { status: 409 });
  }
}
