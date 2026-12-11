import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "@/lib/serverPermissions";
import { applyOrganizationScope, loadActorOrganizationScope } from "@/lib/serverOrganizationScope";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requirePermission(request, "work_orders", "approve");
    if ("response" in auth) return auth.response;
    if (!auth.roleCodes.includes("super_admin")) return NextResponse.json({ error: "Only a Super Admin can decide a Pilot over-quantity exception." }, { status: 403 });
    const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
    const tenant = await resolveTenantContextForRequest(admin, request, auth.user); if (!tenant) return NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 });
    const scope = tenant.organizationId ? [tenant.organizationId] : await loadActorOrganizationScope(admin, auth); const id = (await params).id; let query = admin.from("work_order_pilot_ra_bills").select("id,organization_id,status,over_quantity_exception_status,work_order:work_orders!inner(organization_id,company_id,site_id,creation_request_id,approval_status)").eq("id", id).eq("work_order.approval_status", "approved").not("work_order.creation_request_id", "is", null); query = applyOrganizationScope(query, scope); if (!query) return NextResponse.json({ error: "Pilot RA Bill is outside your organization scope." }, { status: 404 });
    const bill = await query.maybeSingle(); if (bill.error) throw bill.error; if (!bill.data) return NextResponse.json({ error: "Pilot RA Bill not found." }, { status: 404 }); const linkedWorkOrder = Array.isArray(bill.data.work_order) ? bill.data.work_order[0] : bill.data.work_order; if (linkedWorkOrder?.organization_id !== bill.data.organization_id) return NextResponse.json({ error: "Pilot RA Bill is outside your organization scope." }, { status: 404 });
    const body = await request.json().catch(() => ({})); const decision = String(body.decision || ""); if (!["approved", "rejected"].includes(decision)) return NextResponse.json({ error: "Decision must be approved or rejected." }, { status: 422 });
    const result = await admin.rpc("decide_work_order_pilot_ra_bill_over_quantity", { p_id: id, p_actor: auth.user.id, p_decision: decision, p_reason: String(body.reason || "") }); if (result.error) throw result.error;
    return NextResponse.json({ bill: result.data, exception_decision: decision });
  } catch (error: any) { return NextResponse.json({ error: error.message || "Could not decide Pilot over-quantity exception." }, { status: 400 }); }
}
