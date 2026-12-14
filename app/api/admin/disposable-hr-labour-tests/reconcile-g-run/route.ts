import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";

const G_ORGANIZATION_ID = "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145";
const G_RUN_ID = "run_RUNTIME_E2E_G_20261204_1045";
const EXPECTED_PROCUREMENT_RECORDS = [
  "b9b8f977-3619-4847-a960-f9f2a066a52e",
  "191da300-ff23-4f67-bf13-9119b913b294",
  "4db52909-8d8c-4a56-8629-9b72bcfa67d5",
  "f8951e49-0544-4977-87ad-72c366481f31",
];

/**
 * Clone-only repair for a stale disposable organization marker. This creates
 * only the missing tracker parent; business rows are never touched here.
 */
import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  const startedAt = Date.now();
  const stage = (name: string) => console.error(`[g-reconcile] ${name} +${Date.now() - startedAt}ms`);
  try {
    stage("request");
    const access = await requirePlatformOwner(request);
    stage("auth");
    if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({}));
    if (String(body.organization_id || "") !== G_ORGANIZATION_ID || String(body.run_id || "") !== G_RUN_ID) {
      return NextResponse.json({ error: "This reconciliation is restricted to the verified G clone run." }, { status: 400 });
    }
    const admin = platformAdminClient();
    const organization = await admin.from("organizations")
      .select("id,code,status,is_disposable_test,disposable_test_run_id,disposable_test_auth_user_id,disposable_test_status")
      .eq("id", G_ORGANIZATION_ID).maybeSingle();
    if (organization.error) throw organization.error;
    stage("marker");
    const marker = organization.data;
    if (!marker || marker.code !== "SITEQUBE_TEST_RUNTIME_G_20261201" || marker.status !== "active"
      || marker.is_disposable_test !== true || marker.disposable_test_status !== "active"
      || marker.disposable_test_run_id !== G_RUN_ID || !marker.disposable_test_auth_user_id) {
      return NextResponse.json({ error: "The exact active G disposable marker could not be proven." }, { status: 409 });
    }
    const hrParent = await admin.from("disposable_hr_labour_test_runs")
      .select("run_id,organization_id,auth_user_id,status").eq("run_id", G_RUN_ID).eq("organization_id", G_ORGANIZATION_ID).maybeSingle();
    if (hrParent.error) throw hrParent.error;
    stage("hr-parent");
    if (!hrParent.data || hrParent.data.auth_user_id !== marker.disposable_test_auth_user_id || hrParent.data.status !== "active") {
      return NextResponse.json({ error: "The matching active HR/Labour parent could not be proven." }, { status: 409 });
    }
    const procurementRecords = await admin.from("disposable_procurement_test_records")
      .select("record_id,run_id,organization_id").eq("run_id", G_RUN_ID).eq("organization_id", G_ORGANIZATION_ID);
    if (procurementRecords.error) throw procurementRecords.error;
    stage("procurement-records");
    const actual = (procurementRecords.data || []).map((row: any) => row.record_id).sort();
    if (actual.length !== EXPECTED_PROCUREMENT_RECORDS.length || actual.some((id: string, i: number) => id !== [...EXPECTED_PROCUREMENT_RECORDS].sort()[i])) {
      return NextResponse.json({ error: "The four expected G Procurement records could not be proven exact-run owned." }, { status: 409 });
    }
    const existingProcurement = await admin.from("disposable_procurement_test_runs")
      .select("run_id,organization_id,auth_user_id,status").eq("run_id", G_RUN_ID).eq("organization_id", G_ORGANIZATION_ID).maybeSingle();
    if (existingProcurement.error) throw existingProcurement.error;
    stage("procurement-parent");
    if (existingProcurement.data) {
      if (existingProcurement.data.auth_user_id !== marker.disposable_test_auth_user_id || existingProcurement.data.status !== "active") {
        return NextResponse.json({ error: "A conflicting Procurement parent exists; refusing to overwrite it." }, { status: 409 });
      }
      return NextResponse.json({ reconciled: false, already_registered: true, hr_labour_run: hrParent.data, procurement_run: existingProcurement.data });
    }
    const procurement = await admin.from("disposable_procurement_test_runs").insert({
      run_id: G_RUN_ID, organization_id: G_ORGANIZATION_ID, auth_user_id: marker.disposable_test_auth_user_id, status: "active",
    }).select("run_id,organization_id,auth_user_id,status").single();
    if (procurement.error) throw procurement.error;
    stage("inserted-procurement-parent");
    return NextResponse.json({ reconciled: true, already_registered: false, hr_labour_run: hrParent.data, procurement_run: procurement.data });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "G run reconciliation failed." }, { status: 409 });
  }
}
