import { NextResponse } from "next/server";
import { applyCompanySiteScope, audit, jsonError, originatingAttendanceSystem, requireLabourTenantPermission } from "@/app/api/labour/_shared";
import { isMonthEnded } from "@/lib/labour/operations";
import { applyOrganizationScope } from "@/lib/serverOrganizationScope";

async function loadPeriod(access: any, id: string) {
  let query = access.admin.from("labour_attendance_periods").select("*").eq("id", id);
  const orgScoped = applyOrganizationScope(query, access.organizationScope);
  if (!orgScoped) return null;
  query = applyCompanySiteScope(orgScoped, access.assignments);
  if (!query) return null;
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await requireLabourTenantPermission(request, "labour_daily_submission", "pm_approve");
    if ("response" in access) return access.response;
    const { id } = await context.params;
    const period = await loadPeriod(access, id);
    if (!period) return jsonError("Attendance period not found.", 404);
    const workflow = originatingAttendanceSystem(period.originating_attendance_system);
    if (!workflow) return jsonError("This attendance period has no originating attendance workflow. Confirm the historical workflow before finalizing it.", 409);
    if (workflow !== "standard") return jsonError("This approval action is available only for Standard Attendance records.", 403);
    if (period.status !== "submitted") return jsonError("Submit the attendance period before closing.");
    if (!isMonthEnded(period.period_month)) return jsonError("Attendance period cannot be finalized before month end.");
    const { data: wagePeriod, error: wageError } = await access.admin.from("labour_wage_periods").select("id, status").eq("attendance_period_id", id).maybeSingle();
    if (wageError) throw wageError;
    if (wagePeriod && wagePeriod.status === "finalized") return jsonError("Reopen the finalized wage period before changing attendance.");
    const { data: result, error } = await access.admin.rpc("finalize_labour_attendance_period_atomic", {
      p_organization_id: period.organization_id,
      p_period_id: id,
      p_actor: { user_id: access.auth.user.id, name: access.auth.user.user_metadata?.full_name || access.auth.user.email, email: access.auth.user.email || null },
    });
    if (error) throw error;
    const updatePayload = { status: "finalized", atomic_result: result };
    await audit(access, request, {
      moduleCode: "labour_daily_submission",
      action: "approve",
      entityType: "labour_attendance_period",
      recordId: id,
      organizationId: period.organization_id,
      companyId: period.company_id,
      siteId: period.site_id,
      description: "Finalized labour attendance period.",
      oldValues: period,
      newValues: updatePayload,
    });
    return NextResponse.json({ finalized: true });
  } catch (error: any) {
    return jsonError(error.message || "Failed to finalize attendance period.", 500);
  }
}
