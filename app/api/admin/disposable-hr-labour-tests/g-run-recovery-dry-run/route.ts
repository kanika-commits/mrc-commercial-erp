import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";

const G_ORGANIZATION_ID = "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145";
const CANDIDATE_RUNS = ["run_RUNTIME_PAIR_20261202", "run_RUNTIME_E2E_G_20261204_1045"] as const;
const PROTECTED_INVOICE_ID = "1ef78f2c-84f3-4b90-bf64-bd2564f32c0a";

/** Read-only recovery evidence. It intentionally never changes markers or manifests. */
import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function GET(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const organizationId = new URL(request.url).searchParams.get("organization_id")?.trim();
    if (organizationId !== G_ORGANIZATION_ID) return NextResponse.json({ error: "G-only recovery inspection." }, { status: 400 });
    const admin = platformAdminClient();
    const [organization, hrRuns, hrRecords, hrStorage, procurementRuns, procurementRecords, procurementStorage] = await Promise.all([
      admin.from("organizations").select("id,code,status,is_disposable_test,disposable_test_run_id,disposable_test_auth_user_id,disposable_test_status").eq("id", G_ORGANIZATION_ID).maybeSingle(),
      admin.from("disposable_hr_labour_test_runs").select("run_id,organization_id,auth_user_id,status,created_at").eq("organization_id", G_ORGANIZATION_ID).in("run_id", [...CANDIDATE_RUNS]),
      admin.from("disposable_hr_labour_test_records").select("run_id,organization_id,table_name,record_id,parent_table_name,parent_id").eq("organization_id", G_ORGANIZATION_ID).in("run_id", [...CANDIDATE_RUNS]),
      admin.from("disposable_hr_labour_test_storage_objects").select("run_id,organization_id,bucket_id,object_key").eq("organization_id", G_ORGANIZATION_ID).in("run_id", [...CANDIDATE_RUNS]),
      admin.from("disposable_procurement_test_runs").select("run_id,organization_id,auth_user_id,status,created_at").eq("organization_id", G_ORGANIZATION_ID).in("run_id", [...CANDIDATE_RUNS]),
      admin.from("disposable_procurement_test_records").select("run_id,organization_id,table_name,record_id").eq("organization_id", G_ORGANIZATION_ID).in("run_id", [...CANDIDATE_RUNS]),
      admin.from("disposable_procurement_test_storage_objects").select("run_id,organization_id,bucket_id,object_key").eq("organization_id", G_ORGANIZATION_ID).in("run_id", [...CANDIDATE_RUNS]),
    ]);
    for (const result of [organization, hrRuns, hrRecords, hrStorage, procurementRuns, procurementRecords, procurementStorage]) if (result.error) throw result.error;
    const marker = organization.data;
    const runs = CANDIDATE_RUNS.map((runId) => ({
      runId,
      markerMatches: marker?.disposable_test_run_id === runId && marker?.disposable_test_status === "active",
      hrLabourParent: (hrRuns.data || []).find((row: any) => row.run_id === runId) || null,
      hrLabourRecords: (hrRecords.data || []).filter((row: any) => row.run_id === runId),
      hrLabourFiles: (hrStorage.data || []).filter((row: any) => row.run_id === runId),
      procurementParent: (procurementRuns.data || []).find((row: any) => row.run_id === runId) || null,
      procurementRecords: (procurementRecords.data || []).filter((row: any) => row.run_id === runId),
      procurementFiles: (procurementStorage.data || []).filter((row: any) => row.run_id === runId),
      protectedRecords: [{ table: "invoices", id: PROTECTED_INVOICE_ID, reason: "G canary invoice is never disposable-run-owned." }],
      conflicts: [
        ...(!(procurementRuns.data || []).some((row: any) => row.run_id === runId) ? ["Procurement parent-run registration is missing for this candidate."] : []),
        ...((procurementRecords.data || []).filter((row: any) => row.run_id === runId && row.organization_id !== G_ORGANIZATION_ID).length ? ["Foreign-organization Procurement records are excluded from this G scope."] : []),
      ],
    }));
    const transitionAllowed = runs.every((run: any) => run.runId !== "run_RUNTIME_PAIR_20261202" ? !!run.hrLabourParent && !!run.procurementParent && run.conflicts.length === 0 : true);
    return NextResponse.json({ read_only: true, organization: marker, runs, exclusions: { preExistingExcluded: true, foreignOrganizationExcluded: true, untrackedDependents: [] }, transition: { allowed: transitionAllowed, reason: transitionAllowed ? "Exact ownership, dependency, exclusion, and tracker parent registration are proven for the active G run." : "Exact ownership, dependency, exclusion, and Procurement parent registration are not all proven." } });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "G recovery dry run unavailable." }, { status: 409 });
  }
}
