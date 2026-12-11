import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "@/lib/serverPermissions";
import { buildRevisionSnapshot, isRevisionSchemaUnavailable, loadScopedPilotWorkOrder, sha256 } from "@/lib/workOrderPilotRevisions.server";
import { recordHrLabourRecord, trackHrLabourRecordIfActive } from "@/lib/disposableHrLabourCleanup.server";

function admin() { return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!); }
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requirePermission(request, "work_orders", "view"); if ("response" in auth) return auth.response;
    const { id } = await params; const loaded = await loadScopedPilotWorkOrder(admin(), auth, id, request); if (!loaded) return NextResponse.json({ error: "Pilot Work Order not found." }, { status: 404 });
    const { data, error } = await loaded.db.from("work_order_pilot_revisions").select("*, work_order_pilot_revision_items(*), work_order_pilot_revision_artifacts(*)").eq("work_order_id", id).eq("organization_id", loaded.tenant.organizationId).order("revision_number");
    if (error) throw error; return NextResponse.json({ revisions: data || [] });
  } catch (e: any) { if (isRevisionSchemaUnavailable(e)) return NextResponse.json({ error: "Pilot Work Order revisions are not available because the revision schema has not been installed in this database." }, { status: 503 }); return NextResponse.json({ error: e.message || "Failed to load revisions." }, { status: 500 }); }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requirePermission(request, "work_orders", "edit"); if ("response" in auth) return auth.response;
    const { id } = await params; const loaded = await loadScopedPilotWorkOrder(admin(), auth, id, request); if (!loaded) return NextResponse.json({ error: "Pilot Work Order not found." }, { status: 404 });
    if (String(loaded.data.approval_status).toLowerCase() !== "approved") return NextResponse.json({ error: "Only an approved Pilot Work Order can be revised." }, { status: 409 });
    const body = await request.json().catch(() => ({})); const applicableDate = String(body.applicable_date || "").trim(); const requestId = String(body.creation_request_id || "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(applicableDate) || !requestId) return NextResponse.json({ error: "Applicable date and idempotency key are required." }, { status: 400 });
    const { data: items, error: itemsError } = await loaded.db.from("work_order_items").select("*").eq("work_order_id", id).eq("organization_id", loaded.tenant.organizationId).order("sort_order"); if (itemsError) throw itemsError;
    const snapshot = body.snapshot || buildRevisionSnapshot(loaded.data, items || []); const digest = sha256(Buffer.from(JSON.stringify(snapshot)));
    const { data: existing } = await loaded.db.from("work_order_pilot_revisions").select("*").eq("work_order_id", id).eq("organization_id", loaded.tenant.organizationId).eq("creation_request_id", requestId).maybeSingle(); if (existing) return NextResponse.json({ revision: existing, idempotent: true });
    const { data: latest } = await loaded.db.from("work_order_pilot_revisions").select("id,revision_number,status").eq("work_order_id", id).eq("organization_id", loaded.tenant.organizationId).order("revision_number", { ascending: false }).limit(1).maybeSingle();
    if (latest && ["submitted", "approved"].includes(latest.status)) return NextResponse.json({ error: "A submitted revision already exists." }, { status: 409 });
    const revisionNumber = (latest?.revision_number || 0) + 1;
    const { data: revision, error } = await loaded.db.from("work_order_pilot_revisions").insert({ organization_id: loaded.data.organization_id, work_order_id: id, predecessor_revision_id: latest?.id || null, revision_number: revisionNumber, applicable_date: applicableDate, snapshot, snapshot_sha256: digest, creation_request_id: requestId, created_by: auth.user.id }).select("*").single();
    if (error) throw error;
    await trackHrLabourRecordIfActive(loaded.db, revision.organization_id, "work_order_pilot_revisions", revision.id);
    const rows = (snapshot.items || []).map((item: any, index: number) => ({ revision_id: revision.id, source_item_id: item.id || null, sort_order: item.sort_order || index + 1, snapshot: item }));
    if (rows.length) {
      const result = await loaded.db.from("work_order_pilot_revision_items").insert(rows).select("id");
      if (result.error) throw result.error;
      const marker = await loaded.db.from("organizations").select("disposable_test_run_id,disposable_test_status,is_disposable_test").eq("id", revision.organization_id).maybeSingle();
      if (marker.data?.is_disposable_test && marker.data.disposable_test_status === "active" && marker.data.disposable_test_run_id) for (const row of result.data || []) await recordHrLabourRecord(loaded.db, { table: "work_order_pilot_revision_items", id: row.id, organizationId: revision.organization_id, runId: marker.data.disposable_test_run_id, ownership: { strategy: "parent", parentTable: "work_order_pilot_revisions", parentId: revision.id, parentFkColumn: "revision_id" } });
    }
    return NextResponse.json({ revision }, { status: 201 });
  } catch (e: any) { if (isRevisionSchemaUnavailable(e)) return NextResponse.json({ error: "Pilot Work Order revisions are not available because the revision schema has not been installed in this database." }, { status: 503 }); return NextResponse.json({ error: e.message || "Failed to create revision draft." }, { status: 500 }); }
}
