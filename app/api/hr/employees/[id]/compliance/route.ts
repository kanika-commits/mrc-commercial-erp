import { NextResponse } from "next/server";
import {
  HR_EMPLOYEES_MODULE_CODE,
  requireHrTenantPermission,
} from "../../_shared";

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const access = await requireHrTenantPermission(request, HR_EMPLOYEES_MODULE_CODE, "view");
    if ("response" in access) return access.response;
    const { admin, tenant } = access;

    const { id } = await context.params;
    const { data: employee, error: employeeError } = await admin
      .from("hr_employees")
      .select("id, organization_id, company_id, site_id, status")
      .eq("id", id)
      .eq("organization_id", tenant.organizationId)
      .neq("status", "deleted")
      .maybeSingle();

    if (employeeError) throw employeeError;
    if (!employee) return jsonError("Employee was not found.", 404);

    const { data, error } = await admin
      .from("employee_compliance_records")
      .select("id, organization_id, employee_id, record_type, record_number, record_name, issue_date, expiry_date, issuing_authority, metadata, source, status, created_at, updated_at")
      .eq("employee_id", id)
      .eq("organization_id", tenant.organizationId)
      .eq("status", "active")
      .order("record_type", { ascending: true });

    if (error) throw error;

    return NextResponse.json({ complianceRecords: data || [] });
  } catch (error: unknown) {
    return jsonError(errorMessage(error, "Failed to load employee compliance records."), 500);
  }
}
