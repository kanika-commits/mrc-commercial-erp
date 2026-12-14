import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { recordHrLabourRecord, recordHrLabourStorageObject } from "@/lib/disposableHrLabourCleanup.server";

const WORK_ORDER_ID = "22666235-9225-478f-ba30-1b6b1f368b79";
const G_ORGANIZATION_ID = "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145";
const G_RUN_ID = "run_RUNTIME_PAIR_20261202";
const G_AUTH_USER_ID = "4205c12d-09d3-4f41-9806-b61f1a6684a8";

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
    const runId = String(body.run_id || "").trim();
    const workOrderId = String(body.work_order_id || "").trim();
    const dryRun = body.dry_run !== false;
    if (organizationId !== G_ORGANIZATION_ID || runId !== G_RUN_ID || workOrderId !== WORK_ORDER_ID) {
      return fail("This repair is restricted to the verified active G Work Order run.", 400);
    }

    const admin = platformAdminClient();
    const run = await admin.from("disposable_hr_labour_test_runs")
      .select("run_id,organization_id,auth_user_id,status")
      .eq("run_id", runId).eq("organization_id", organizationId).maybeSingle();
    if (run.error) throw run.error;
    if (!run.data || run.data.status !== "active" || run.data.auth_user_id !== G_AUTH_USER_ID) {
      return fail("The exact active G run could not be verified.");
    }

    const workOrder = await admin.from("work_orders")
      .select("id,organization_id,wo_number,created_by_name,created_by_email,created_at_user,created_at,status,approval_status,company_id,site_id")
      .eq("id", workOrderId).eq("organization_id", organizationId).maybeSingle();
    if (workOrder.error) throw workOrder.error;
    if (!workOrder.data) return fail("The verified Work Order is not present in the G organization.");
    if (String(workOrder.data.created_by_email || "").toLowerCase() !== "siteqube.runtime.tenant.g.20261201@siteqube.in") {
      return fail("Work Order creator evidence does not match the dedicated G test user.");
    }

    const audit = await admin.from("erp_audit_logs")
      .select("record_id,created_by,created_by_email,created_at,action,entity_type")
      .eq("record_id", workOrderId).eq("entity_type", "work_order")
      .in("action", ["create", "approve", "approved"])
      .order("created_at", { ascending: true });
    if (audit.error) throw audit.error;
    const createAudit = (audit.data || []).find((row: any) => row.action === "create" && row.created_by === G_AUTH_USER_ID);
    if (!createAudit) return fail("No exact G creator audit event proves Work Order provenance.");

    const vendors = await admin.from("work_order_vendors").select("id,organization_id,work_order_id").eq("organization_id", organizationId).eq("work_order_id", workOrderId);
    const items = await admin.from("work_order_items").select("id,organization_id,work_order_id").eq("organization_id", organizationId).eq("work_order_id", workOrderId);
    const documents = await admin.from("work_order_documents").select("id,organization_id,work_order_id,file_path,file_url,file_name").eq("organization_id", organizationId).eq("work_order_id", workOrderId);
    for (const result of [vendors, items, documents]) if (result.error) throw result.error;
    const rows = [
      { table: "work_orders", id: workOrderId, ownership: { strategy: "direct" as const, column: "organization_id" as const } },
      ...(vendors.data || []).map((row: any) => ({ table: "work_order_vendors", id: row.id, ownership: { strategy: "parent" as const, parentTable: "work_orders", parentId: workOrderId, parentFkColumn: "work_order_id" } })),
      ...(items.data || []).map((row: any) => ({ table: "work_order_items", id: row.id, ownership: { strategy: "parent" as const, parentTable: "work_orders", parentId: workOrderId, parentFkColumn: "work_order_id" } })),
      ...(documents.data || []).map((row: any) => ({ table: "work_order_documents", id: row.id, ownership: { strategy: "parent" as const, parentTable: "work_orders", parentId: workOrderId, parentFkColumn: "work_order_id" } })),
    ];
    const storage: Array<{ bucket: string; key: string }> = [];
    for (const document of documents.data || []) {
      const key = String(document.file_path || document.file_url || "").replace(/^\/+/, "");
      const exactPendingKey = new RegExp(`^pending/${organizationId}/${workOrderId}/[^/]+$`, "i");
      if (!key || (!key.startsWith(`${organizationId}/`) && !exactPendingKey.test(key))) return fail(`Document ${document.id} has no organization-scoped storage key (file_path=${String(document.file_path || "")}, file_url=${String(document.file_url || "")}).`);
      const slash = key.lastIndexOf("/");
      const prefix = slash > 0 ? key.slice(0, slash) : "";
      const listed = await admin.storage.from("work-order-documents").list(prefix, { limit: 1000 });
      if (listed.error) throw listed.error;
      if (!(listed.data || []).some((entry: any) => `${prefix ? `${prefix}/` : ""}${entry.name}` === key)) return fail(`Storage object ${key} could not be verified.`);
      storage.push({ bucket: "work-order-documents", key });
    }

    const plan = { runId, organizationId, workOrderId, woNumber: workOrder.data.wo_number, auditEvents: audit.data || [], records: rows, storage };
    if (dryRun) return NextResponse.json({ dry_run: true, proven: true, plan });
    for (const row of rows) await recordHrLabourRecord(admin, { runId, organizationId, table: row.table, id: row.id, ownership: row.ownership });
    for (const object of storage) {
      const existing = await admin.from("disposable_hr_labour_test_storage_objects").select("id").eq("run_id", runId).eq("organization_id", organizationId).eq("bucket_id", object.bucket).eq("object_key", object.key).maybeSingle();
      if (existing.error) throw existing.error;
      if (!existing.data) await recordHrLabourStorageObject(admin, { runId, organizationId, bucket: object.bucket, key: object.key });
    }
    return NextResponse.json({ repaired: true, proven: true, plan });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Work Order manifest repair failed." }, { status: 409 });
  }
}
