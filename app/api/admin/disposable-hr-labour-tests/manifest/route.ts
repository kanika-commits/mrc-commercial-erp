import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { loadDisposableUserRecords } from "@/lib/disposableHrLabourUserTracking.server";

/**
 * Read-only inspection for the exact disposable HR/Labour run manifest.
 * This intentionally exposes no mutation controls and never changes run state.
 */
import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function GET(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;

    const url = new URL(request.url);
    const organizationIds = Array.from(new Set(
      url.searchParams.getAll("organization_id").map((value) => value.trim()).filter(Boolean),
    ));
    if (!organizationIds.length) {
      return NextResponse.json({ error: "At least one organization_id is required." }, { status: 400 });
    }

    const admin = platformAdminClient();
    const [runs, records, storage] = await Promise.all([
      admin
        .from("disposable_hr_labour_test_runs")
        .select("run_id, organization_id, auth_user_id, status, created_at")
        .in("organization_id", organizationIds)
        .order("created_at", { ascending: false }),
      admin
        .from("disposable_hr_labour_test_records")
        .select("run_id, organization_id, table_name, record_id, ownership_strategy, ownership_column, parent_table_name, parent_id, parent_fk_column, created_at")
        .in("organization_id", organizationIds)
        .order("created_at", { ascending: true }),
      admin
        .from("disposable_hr_labour_test_storage_objects")
        .select("run_id, organization_id, bucket_id, object_key, created_at")
        .in("organization_id", organizationIds)
        .order("created_at", { ascending: true }),
    ]);
    for (const result of [runs, records, storage]) {
      if (result.error) throw result.error;
    }
    const userRecords = [];
    for (const run of runs.data || []) {
      if (!organizationIds.includes(run.organization_id)) continue;
      const rows = await loadDisposableUserRecords(admin, run.run_id, run.organization_id, run.auth_user_id);
      userRecords.push(...rows);
    }

    return NextResponse.json({
      organization_ids: organizationIds,
      runs: runs.data || [],
      records: records.data || [],
      storage: storage.data || [],
      user_records: userRecords,
      read_only: true,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Disposable manifest inspection is unavailable." }, { status: 409 });
  }
}
