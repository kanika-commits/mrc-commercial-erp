import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";

const ORG = "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145";
const RUN = "run_RUNTIME_E2E_G_20261204_1045";
const GRN = "49813174-c943-4437-9365-46a3d5dba07b";

import { requirePreviewTestControls } from "@/lib/previewTestControls";

export async function POST(request: Request) {
  const previewGuard = requirePreviewTestControls();
  if (previewGuard) return previewGuard;
  try {
    const access = await requirePlatformOwner(request);
    if ("response" in access) return access.response;
    const admin = platformAdminClient();
    const marker = await admin.from("organizations").select("id,code,status,is_disposable_test,disposable_test_run_id,disposable_test_status").eq("id", ORG).maybeSingle();
    if (marker.error) throw marker.error;
    const m = marker.data;
    if (!m || m.code !== "SITEQUBE_TEST_RUNTIME_G_20261201" || m.status !== "active" || m.is_disposable_test !== true || m.disposable_test_run_id !== RUN || m.disposable_test_status !== "cleaning") return NextResponse.json({ error: "Exact G run is not in the supported cleaning state." }, { status: 409 });
    const receipt = await admin.from("procurement_goods_receipts").select("id,organization_id,status").eq("id", GRN).eq("organization_id", ORG).maybeSingle();
    if (receipt.error) throw receipt.error;
    if (!receipt.data || receipt.data.status !== "finalized") return NextResponse.json({ error: "Exact G GRN is not finalized." }, { status: 409 });
    const docs = await admin.from("procurement_goods_receipt_documents").select("id,storage_bucket,storage_key,status").eq("grn_id", GRN).eq("organization_id", ORG).eq("status", "active");
    if (docs.error) throw docs.error;
    const keys = (docs.data || []).filter((d: any) => d.storage_bucket && d.storage_key).map((d: any) => ({ bucket_id: d.storage_bucket, object_key: d.storage_key }));
    if (!keys.length) return NextResponse.json({ error: "No exact G GRN storage objects were proven." }, { status: 409 });
    const existing = await admin.from("disposable_procurement_test_storage_objects").select("bucket_id,object_key").eq("organization_id", ORG).eq("run_id", RUN);
    if (existing.error) throw existing.error;
    const have = new Set((existing.data || []).map((d: any) => `${d.bucket_id}:${d.object_key}`));
    const missing = keys.filter((d: any) => !have.has(`${d.bucket_id}:${d.object_key}`));
    if (missing.length) {
      const inserted = await admin.from("disposable_procurement_test_storage_objects").insert(missing.map((d: any) => ({ organization_id: ORG, run_id: RUN, bucket_id: d.bucket_id, object_key: d.object_key })));
      if (inserted.error) throw inserted.error;
    }
    return NextResponse.json({ reconciled: true, organization_id: ORG, run_id: RUN, grn_id: GRN, document_count: docs.data?.length || 0, storage_objects: keys.length, inserted: missing.length, marker_status: "cleaning", protected_exclusions: ["canary", "Pair run", "MRC", "other tenants"], writes: ["storage manifest rows only"] });
  } catch (error: any) { return NextResponse.json({ error: error?.message || "GRN storage reconciliation failed." }, { status: 409 }); }
}
