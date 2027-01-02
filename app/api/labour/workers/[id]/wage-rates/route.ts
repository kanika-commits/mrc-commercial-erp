import { NextResponse } from "next/server";
import {
  actorFields,
  audit,
  jsonError,
  loadScopedWorker,
  requireLabourTenantPermission,
  validateTrade,
  validateWorkOrder,
} from "@/app/api/labour/_shared";
import { isValidActionValue, normalizeText, WAGE_TYPES } from "@/lib/labour/constants";
import { overlapsDateRange } from "@/lib/labour/operations";

function text(value: unknown) {
  const next = normalizeText(value);
  return next || null;
}

function previousDay(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function wholeRupee(value: unknown) {
  const next = String(value ?? "").trim();
  if (!/^\d+$/.test(next)) return null;
  const amount = Number(next);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

function canCorrectRate(roleCodes: string[]) {
  return roleCodes.includes("platform_owner");
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await requireLabourTenantPermission(request, "labour_workers", "change_rate");
    if ("response" in access) return access.response;
    const { id } = await context.params;
    const worker = await loadScopedWorker(access, id);
    if (!worker) return jsonError("Labourer not found.", 404);
    const { data, error } = await access.admin
      .from("labour_wage_rates")
      .select("*, labour_trades(trade_name, trade_code), work_orders(wo_number)")
      .eq("labour_worker_id", id)
      .eq("organization_id", worker.organization_id)
      .order("effective_from", { ascending: false });
    if (error) throw error;
    return NextResponse.json({ wage_rates: data || [] });
  } catch (error: any) {
    return jsonError(error.message || "Failed to load wage rates.", 500);
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await requireLabourTenantPermission(request, "labour_workers", "change_rate");
    if ("response" in access) return access.response;
    const { id } = await context.params;
    const worker = await loadScopedWorker(access, id);
    if (!worker) return jsonError("Labourer not found.", 404);
    const payload = await request.json().catch(() => ({}));
    const wageType = text(payload.wage_type) || "daily";
    const effectiveFrom = text(payload.effective_from);
    const effectiveTo = text(payload.effective_to);
    const baseRate = wholeRupee(payload.base_rate);
    const reason = text(payload.reason);
    if (!isValidActionValue(WAGE_TYPES, wageType)) return jsonError("Invalid wage type.");
    if (!effectiveFrom) return jsonError("Effective from date is required.");
    if (!reason || reason.length < 10) return jsonError("Reason must be at least 10 characters.");
    if (baseRate === null) return jsonError("New Daily Rate must be a positive whole rupee amount.");
    if (effectiveTo && effectiveTo < effectiveFrom) return jsonError("Effective to cannot be before effective from.");
    const { data: currentDeployment, error: currentDeploymentError } = await access.admin
      .from("labour_deployments")
      .select("id, effective_from, wage_rate, company_id, site_id")
      .eq("labour_worker_id", id)
      .eq("organization_id", worker.organization_id)
      .eq("status", "active")
      .is("effective_to", null)
      .maybeSingle();
    if (currentDeploymentError) throw currentDeploymentError;
    const rateCorrection = payload.rate_correction === true;
    if (rateCorrection && !canCorrectRate(access.auth.roleCodes)) return jsonError("Only the Platform Owner can correct an existing wage rate.", 403);
    if (currentDeployment && effectiveFrom <= currentDeployment.effective_from && !rateCorrection) {
      return jsonError(`Effective from date must be after the current deployment start date (${currentDeployment.effective_from}).`);
    }
    const tradeCheck = await validateTrade(access, worker.organization_id, payload.trade_id || worker.labour_trade_id);
    if ("error" in tradeCheck) return jsonError(tradeCheck.error || "Selected labour category is not available.", 403);
    const workOrderCheck = await validateWorkOrder(access, worker.organization_id, worker.current_company_id, worker.current_site_id, payload.work_order_id || worker.current_work_order_id);
    if ("error" in workOrderCheck) return jsonError(workOrderCheck.error || "Selected Work Order is not available.", 403);

    const { data: existing, error: existingError } = await access.admin
      .from("labour_wage_rates")
      .select("id, base_rate, effective_from, effective_to, status, overtime_rate_type, overtime_rate, weekly_off_paid, holiday_paid")
      .eq("labour_worker_id", id)
      .eq("organization_id", worker.organization_id)
      .neq("status", "cancelled");
    if (existingError) throw existingError;
    const currentRate = (existing || []).find((rate: any) => rate.effective_from <= effectiveFrom && (!rate.effective_to || rate.effective_to >= effectiveFrom));
    if (!rateCorrection && currentRate && Number(currentRate.base_rate) === baseRate) {
      return jsonError("New Daily Rate must differ from the currently effective rate.");
    }
    if (rateCorrection) {
      if (!currentDeployment || effectiveFrom !== currentDeployment.effective_from) return jsonError("Rate correction must use the current deployment start date.");
      const [{ count: attendanceCount, error: attendanceError }, { count: wageLineCount, error: wageLineError }] = await Promise.all([
        access.admin.from("labour_attendance").select("id", { count: "exact", head: true }).eq("deployment_id", currentDeployment.id),
        access.admin.from("labour_wage_lines").select("id", { count: "exact", head: true }).eq("labour_worker_id", id).eq("deployment_id", currentDeployment.id),
      ]);
      if (attendanceError) throw attendanceError;
      if (wageLineError) throw wageLineError;
      if ((attendanceCount || 0) > 0 || (wageLineCount || 0) > 0) return jsonError("This wage rate is referenced by attendance or payroll history and cannot be corrected.", 409);
      if (!currentRate) {
        if (currentDeployment.wage_rate === null || currentDeployment.wage_rate === undefined) return jsonError("No existing wage rate is available to correct.");
        if (Number(currentDeployment.wage_rate) === baseRate) return jsonError("New Daily Rate must differ from the currently effective rate.");
        const { data: correctedDeployment, error: deploymentCorrectionError } = await access.admin.from("labour_deployments")
          .update({ wage_rate: baseRate, updated_at: new Date().toISOString(), ...actorFields(access.auth, "updated") })
          .eq("id", currentDeployment.id)
          .eq("organization_id", worker.organization_id)
          .select("id")
          .single();
        if (deploymentCorrectionError) throw deploymentCorrectionError;
        await audit(access, request, { moduleCode: "labour_deployments", action: "update", entityType: "labour_deployment", recordId: correctedDeployment.id, parentEntityType: "labour_worker", parentRecordId: id, organizationId: worker.organization_id, companyId: currentDeployment.company_id, siteId: currentDeployment.site_id, description: "Corrected legacy deployment wage rate before attendance/payroll history existed.", oldValues: { wage_rate: currentDeployment.wage_rate, reason }, newValues: { wage_rate: baseRate, reason } } as any);
        return NextResponse.json({ deployment_id: correctedDeployment.id, corrected: true, legacy_rate: true });
      }
      if (currentRate.effective_from !== effectiveFrom) return jsonError("The existing effective-dated wage rate does not match the deployment start date.");
      const { data: corrected, error: correctionError } = await access.admin.from("labour_wage_rates")
        .update({ base_rate: baseRate, reason, ...actorFields(access.auth, "updated"), updated_at: new Date().toISOString() })
        .eq("id", currentRate.id)
        .eq("organization_id", worker.organization_id)
        .select("id")
        .single();
      if (correctionError) throw correctionError;
      await audit(access, request, { moduleCode: "labour_wage_rates", action: "update", entityType: "labour_wage_rate", recordId: corrected.id, parentEntityType: "labour_worker", parentRecordId: id, organizationId: worker.organization_id, companyId: worker.current_company_id, siteId: worker.current_site_id, description: "Corrected labour wage rate before attendance/payroll history existed.", oldValues: { base_rate: currentRate.base_rate, reason }, newValues: { base_rate: baseRate, reason } } as any);
      return NextResponse.json({ wage_rate_id: corrected.id, corrected: true });
    }
    const closePreviousRate = currentRate && currentRate.effective_from < effectiveFrom && !currentRate.effective_to ? currentRate : null;
    if ((existing || []).some((rate: any) => rate.id !== closePreviousRate?.id && overlapsDateRange(effectiveFrom, effectiveTo, rate.effective_from, rate.effective_to))) {
      return jsonError("Wage rate dates overlap an existing wage rate.");
    }

    if (closePreviousRate) {
      const { error: closeError } = await access.admin
        .from("labour_wage_rates")
        .update({ effective_to: previousDay(effectiveFrom), updated_at: new Date().toISOString(), ...actorFields(access.auth, "updated") })
        .eq("id", closePreviousRate.id)
        .eq("organization_id", worker.organization_id);
      if (closeError) throw closeError;
    }

    const { data: deployment, error: deploymentError } = await access.admin
      .from("labour_deployments")
      .select("id, contractor_profile_id, company_id, site_id, work_order_id, labour_trade_id, skill_level")
      .eq("labour_worker_id", id)
      .eq("organization_id", worker.organization_id)
      .eq("status", "active")
      .is("effective_to", null)
      .maybeSingle();
    if (deploymentError) throw deploymentError;
    if (!deployment?.company_id || !deployment?.site_id) return jsonError("A current deployment is required before updating Daily Rate.", 409);

    const insertPayload = {
      organization_id: worker.organization_id,
      labour_worker_id: id,
      deployment_id: text(payload.deployment_id) || deployment?.id || null,
      contractor_profile_id: deployment?.contractor_profile_id || worker.current_contractor_profile_id,
      company_id: deployment?.company_id || worker.current_company_id,
      site_id: deployment?.site_id || worker.current_site_id,
      work_order_id: text(payload.work_order_id) || deployment?.work_order_id || worker.current_work_order_id,
      trade_id: text(payload.trade_id) || deployment?.labour_trade_id || worker.labour_trade_id,
      skill_level: text(payload.skill_level) || deployment?.skill_level || worker.skill_level,
      wage_type: wageType,
      base_rate: baseRate,
      overtime_rate_type: text(payload.overtime_rate_type) || currentRate?.overtime_rate_type || "hourly",
      // A missing or explicit JSON null means “keep the current setting”; only
      // a concrete value is allowed to replace the existing overtime rate.
      overtime_rate: payload.overtime_rate === undefined || payload.overtime_rate === null
        ? (currentRate?.overtime_rate ?? null)
        : payload.overtime_rate,
      weekly_off_paid: payload.weekly_off_paid === undefined ? Boolean(currentRate?.weekly_off_paid) : Boolean(payload.weekly_off_paid),
      holiday_paid: payload.holiday_paid === undefined ? Boolean(currentRate?.holiday_paid) : Boolean(payload.holiday_paid),
      effective_from: effectiveFrom,
      effective_to: effectiveTo,
      status: text(payload.status) || "active",
      reason,
      ...actorFields(access.auth, "created"),
    };
    const { data, error } = await access.admin.from("labour_wage_rates").insert(insertPayload).select("id").single();
    if (error) throw error;
    await audit(access, request, {
      moduleCode: "labour_wage_rates",
      action: "create",
      entityType: "labour_wage_rate",
      recordId: data.id,
      parentEntityType: "labour_worker",
      parentRecordId: id,
      organizationId: worker.organization_id,
      companyId: worker.current_company_id,
      siteId: worker.current_site_id,
      description: "Changed labour daily rate.",
      oldValues: closePreviousRate ? { closed_previous_rate: closePreviousRate, effective_to: previousDay(effectiveFrom) } : currentRate ? { previous_rate: currentRate } : null,
      newValues: insertPayload,
    });
    return NextResponse.json({ wage_rate_id: data.id });
  } catch (error: any) {
    return jsonError(error.message || "Failed to save wage rate.", 500);
  }
}
