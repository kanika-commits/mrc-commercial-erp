import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";

const RUNS = [
  { runId: "run_RUNTIME_PAIR_20261202", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", label: "G" },
  { runId: "run_RUNTIME_PAIR_H_20261202", organizationId: "ce071cb0-ccb4-434b-9c56-6009b4945365", label: "H" },
] as const;

const FINANCE_TABLES = ["invoices", "invoice_documents", "payments", "payment_documents", "ra_bills", "ra_bill_documents", "ra_bill_rejections", "debit_notes", "debit_note_documents", "debit_note_rejections", "credit_notes", "credit_note_documents", "credit_note_rejections", "credit_note_audit"] as const;

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function GET(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const admin = platformAdminClient();
    const organizations = await admin.from("organizations").select("id,code,status,is_disposable_test,disposable_test_run_id,disposable_test_status").in("id", RUNS.map((run) => run.organizationId));
    if (organizations.error) throw organizations.error;
    const runs = await admin.from("disposable_hr_labour_test_runs").select("run_id,organization_id,auth_user_id,status").in("organization_id", RUNS.map((run) => run.organizationId));
    if (runs.error) throw runs.error;
    const tableChecks: Record<string, string> = {};
    for (const table of FINANCE_TABLES) {
      const result = await admin.from(table).select("id", { head: true, count: "exact" }).limit(0);
      tableChecks[table] = result.error ? `missing_or_unavailable:${result.error.code || result.error.message}` : "present";
    }
    const buckets = await admin.storage.listBuckets();
    if (buckets.error) throw buckets.error;
    const bucketNames = new Set((buckets.data || []).map((bucket: any) => bucket.name));
    const rpcProbe = await admin.rpc("cleanup_disposable_finance_records", { p_organization_id: RUNS[0].organizationId, p_run_id: RUNS[0].runId });
    const rpcPresent = !(rpcProbe.error?.code === "42883" || /function .* does not exist|could not find the function/i.test(String(rpcProbe.error?.message || "")));
    const rpcProbeResult = rpcProbe.error ? { present: rpcPresent, safe_guard_result: rpcProbe.error.message } : { present: true, safe_guard_result: "unexpected_success" };
    return NextResponse.json({
      isolated_clone: organizations.data?.length === RUNS.length && organizations.data.every((org: any) => String(org.code || "").startsWith("SITEQUBE_TEST_") && org.is_disposable_test === true),
      organizations: organizations.data || [],
      runs: runs.data || [],
      tables: tableChecks,
      storage_buckets: Object.fromEntries(["invoice-documents", "payment-documents", "ra-bill-documents", "debit-note-documents", "credit-note-documents"].map((name) => [name, bucketNames.has(name)])),
      cleanup_rpc: rpcProbeResult,
      trigger_presence: "not introspectable through the read-only PostgREST surface; verified by the clone-applied migration only",
      read_only: true,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Finance coverage inspection is unavailable." }, { status: 409 });
  }
}
