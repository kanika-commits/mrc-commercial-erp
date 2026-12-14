import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";

const G_ORGANIZATION_ID = "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145";

function fail(message: string, status = 409) {
  return NextResponse.json({ error: message }, { status });
}

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const body = await request.json().catch(() => ({}));
    const organizationId = String(body.organization_id || "").trim();
    if (organizationId !== G_ORGANIZATION_ID) return fail("This repair is restricted to the verified disposable G organization.", 400);
    const ids = ["period_id", "submission_id", "attendance_id"].map((key) => String(body[key] || "").trim());
    if (ids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) return fail("All three attendance record IDs are required.", 400);
    const admin = platformAdminClient();
    const marker = await admin.from("organizations").select("id,is_disposable_test,disposable_test_status,disposable_test_run_id,disposable_test_auth_user_id").eq("id", organizationId).maybeSingle();
    if (marker.error) throw marker.error;
    if (!marker.data?.is_disposable_test || marker.data.disposable_test_status !== "active" || !marker.data.disposable_test_run_id) return fail("The G organization is not the exact active disposable run.");
    const result = await admin.rpc("repair_disposable_employee_attendance_manifest", {
      p_organization_id: organizationId,
      p_period_id: ids[0],
      p_submission_id: ids[1],
      p_attendance_id: ids[2],
      p_repair: body.dry_run === false,
    });
    if (result.error) throw result.error;
    return NextResponse.json({ ...result.data, read_only: body.dry_run !== false });
  } catch (error: any) {
    return fail(error?.message || "Attendance provenance repair failed.");
  }
}
