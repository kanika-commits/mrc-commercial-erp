import { NextResponse } from "next/server";
import { recordAuditEvent } from "@/lib/auditEvent";
import { actorFields, adminClient, applyOrganizationAccess, jsonError, REQUISITION_MODULE, validateOrganizationSiteAccess } from "@/lib/serverProcurementAccess";
import { requirePurchaseOrderPermission } from "@/lib/serverPurchaseOrderAccess";

async function load(admin: any, auth: any, id: string) {
  let query = applyOrganizationAccess(admin.from("purchase_requisitions").select("*").eq("id", id).neq("status", "deleted"), auth);
  if (!query) return null;
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const itemResult = await admin.from("purchase_requisition_items").select("id, required_by_date").eq("requisition_id", id);
  if (itemResult.error) throw itemResult.error;
  data.items = itemResult.data || [];
  const scope = await validateOrganizationSiteAccess(admin, auth, data.company_id, data.site_id);
  if ("error" in scope) return null;
  return data;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const requestId = crypto.randomUUID(); const trace = (stage: string) => console.info(`[PR-trace ${requestId}] POST-submit ${stage}`);
  try {
    trace("entry");
    const auth = await requirePurchaseOrderPermission(request, REQUISITION_MODULE, "submit");
    trace("auth");
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const admin = adminClient();
    const row = await load(admin, auth, id);
    trace("draft-read");
    if (!row) return jsonError("Requisition was not found.", 404);
    if (!(row.items || []).length || (row.items || []).some((item: any) => !item.required_by_date)) return jsonError("Required By is required for every material line before submit.", 400);
    const actor = actorFields(auth.user);
    const rpcName = row.procurement_flow === "billing_engineer"
      ? "submit_purchase_requisition_billing_atomic"
      : "submit_purchase_requisition_for_approval_atomic";
    const rpcStartedAt = Date.now();
    const result = await admin.rpc(rpcName, { p_requisition_id: id, p_actor: { user_id: auth.user.id, organization_id: row.organization_id, name: actor.updated_by_name, email: actor.updated_by_email } });
    const rpcDurationMs = Date.now() - rpcStartedAt;
    trace(`submit-tracking duration_ms=${rpcDurationMs}`);
    if (result.error) {
      console.info(`[PR-trace ${requestId}] POST-submit rpc-error duration_ms=${rpcDurationMs} code=${result.error.code || "none"} message=${JSON.stringify(String(result.error.message || "unknown").slice(0, 240))}`);
      return NextResponse.json({
        error: result.error.message || "Failed to submit requisition.",
        details: result.error.details || null,
        hint: result.error.hint || null,
        code: result.error.code || null,
      }, { status: 400 });
    }
    try { await recordAuditEvent(admin, auth.user, { organizationId: row.organization_id, companyId: row.company_id, siteId: row.site_id, moduleCode: REQUISITION_MODULE, entityType: "purchase_requisition", recordId: id, recordNumber: row.requisition_number, action: "submit", actionCategory: "workflow", activityLabel: row.status === "sent_back" ? "Resubmitted Purchase Requisition" : "Submitted Purchase Requisition", description: `Submitted purchase requisition ${row.requisition_number}.`, oldValues: { status: row.status }, newValues: result.data }, request); } catch (auditError) { console.error("[Procurement Audit] Requisition submit audit failed", auditError); }
    trace("response"); return NextResponse.json({ ok: true, ...result.data });
  } catch (error: any) { trace("error"); return NextResponse.json({ error: error.message || "Failed to submit requisition." }, { status: 500 }); }
}
