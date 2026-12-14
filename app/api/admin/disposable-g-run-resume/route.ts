import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { buildDisposableProcurementCleanupPlan } from "@/lib/disposableOrganizationTestLifecycle";
import { loadDisposableProcurementCleanupSnapshot } from "@/lib/disposableProcurementCleanup.server";

const ORG = "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145";
const RUN = "run_RUNTIME_E2E_G_20261204_1045";

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const admin = platformAdminClient();
    const markerResult = await admin.from("organizations")
      .select("id,code,status,is_disposable_test,disposable_test_run_id,disposable_test_auth_user_id,disposable_test_status")
      .eq("id", ORG).maybeSingle();
    if (markerResult.error) throw markerResult.error;
    const marker = markerResult.data;
    if (!marker || marker.code !== "SITEQUBE_TEST_RUNTIME_G_20261201" || marker.status !== "active"
      || marker.is_disposable_test !== true || marker.disposable_test_run_id !== RUN
      || marker.disposable_test_status !== "cleaning" || !marker.disposable_test_auth_user_id) {
      return NextResponse.json({ error: "Exact G run is not in the supported cleaning state with a preserved owner." }, { status: 409 });
    }

    const snapshot = await loadDisposableProcurementCleanupSnapshot(admin, ORG, RUN);
    if (snapshot.authUserId !== marker.disposable_test_auth_user_id) {
      return NextResponse.json({ error: "Cleanup snapshot owner does not match the existing G run owner." }, { status: 409 });
    }
    const plan = buildDisposableProcurementCleanupPlan(snapshot) as any;
    const untracked = Array.isArray(plan.untrackedDependents) ? plan.untrackedDependents : [];
    const unsafe = Array.isArray(plan.unsafeOperations) ? plan.unsafeOperations : [];
    if (untracked.length || unsafe.length) {
      return NextResponse.json({ error: "Resume refused: cleanup proof is not clean.", untrackedDependents: untracked, unsafeOperations: unsafe }, { status: 409 });
    }

    const update = await admin.from("organizations").update({ disposable_test_status: "active" })
      .eq("id", ORG).eq("status", "active").eq("is_disposable_test", true)
      .eq("disposable_test_run_id", RUN).eq("disposable_test_auth_user_id", marker.disposable_test_auth_user_id)
      .eq("disposable_test_status", "cleaning");
    if (update.error) throw update.error;
    return NextResponse.json({ resumed: true, organization_id: ORG, run_id: RUN, auth_user_id: marker.disposable_test_auth_user_id, status: "active", untracked_dependents: 0, unsafe_operations: 0, protected_exclusions: ["canary", "Pair run", "MRC", "pre-existing G records", "other tenants"], writes: ["organizations.disposable_test_status only"] });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "G run resume refused." }, { status: 409 });
  }
}
