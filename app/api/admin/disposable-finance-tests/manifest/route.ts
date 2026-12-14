import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import {
  buildDisposableProcurementCleanupPlan,
  type DisposableCleanupSnapshot,
} from "@/lib/disposableOrganizationTestLifecycle";
import { loadDisposableProcurementCleanupSnapshot } from "@/lib/disposableProcurementCleanup.server";

const RUNS = new Map([
  ["run_RUNTIME_PAIR_20261202:d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", "G"],
  ["run_RUNTIME_PAIR_H_20261202:ce071cb0-ccb4-434b-9c56-6009b4945365", "H"],
]);

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function GET(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const url = new URL(request.url);
    const runId = url.searchParams.get("run_id")?.trim() || "";
    const organizationId = url.searchParams.get("organization_id")?.trim() || "";
    const label = RUNS.get(`${runId}:${organizationId}`);
    if (!label) return NextResponse.json({ error: "Only the active exact G/H runtime runs are supported." }, { status: 400 });

    const admin = platformAdminClient();
    const snapshot = await loadDisposableProcurementCleanupSnapshot(admin, organizationId, runId);
    const plan = buildDisposableProcurementCleanupPlan(snapshot as DisposableCleanupSnapshot);
    const financeTables = [
      "invoices", "invoice_documents", "payments", "payment_documents", "ra_bills",
      "ra_bill_documents", "ra_bill_rejections", "debit_notes", "debit_note_documents",
      "debit_note_rejections", "credit_notes", "credit_note_documents",
      "credit_note_rejections", "credit_note_audit",
    ];
    const rows: Record<string, unknown[]> = {};
    for (const table of financeTables) {
      const result = await admin.from(table).select("*").eq("organization_id", organizationId).limit(1000);
      if (result.error) throw result.error;
      rows[table] = result.data || [];
    }
    return NextResponse.json({
      read_only: true,
      run: { label, runId, organizationId },
      manifest: snapshot.records,
      storage: snapshot.storageObjects,
      untracked_dependents: snapshot.untrackedDependents,
      cleanup_dry_run: { operations: plan, operation_count: plan.length },
      finance_rows: rows,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Finance manifest inspection is unavailable." }, { status: 409 });
  }
}
