import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "@/lib/serverPermissions";
import { recordAuditEvent } from "@/lib/auditEvent";
import {
  applyOrganizationScope,
  loadActorOrganizationScope,
  resolveWriteOrganizationId,
} from "@/lib/serverOrganizationScope";
import { requireHrTenantPermission } from "@/app/api/hr/employees/_shared";
import { trackHrLabourRecordIfActive } from "@/lib/disposableHrLabourCleanup.server";

const MODULE_CODE = "hr_departments";

function adminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const purpose = searchParams.get("purpose")?.trim();
    const permissionModule = purpose === "employee_lookup" ? "hr_employees" : MODULE_CODE;
    const access = await requireHrTenantPermission(request, permissionModule, "view");

    if ("response" in access) return access.response;

    const { admin, tenant } = access;
    const organizationScope = tenant.organizationId ? [tenant.organizationId] : [];
    const requestedOrganizationId = searchParams.get("organization_id")?.trim() || null;
    if (requestedOrganizationId && tenant.organizationId && requestedOrganizationId !== tenant.organizationId) {
      return NextResponse.json({ error: "The selected organization is not available for this tenant." }, { status: 404 });
    }
    let query = admin
      .from("hr_departments")
      .select(purpose === "employee_lookup" ? "id, organization_id, department_name, status" : "id, organization_id, department_name, department_code, status, created_at, updated_at")
      .neq("status", "deleted")
      .order("department_name", { ascending: true });

    const scopedQuery = applyOrganizationScope(query, organizationScope);
    if (!scopedQuery) {
      return NextResponse.json({ departments: [] });
    }

    query = scopedQuery;
    if (requestedOrganizationId) query = query.eq("organization_id", requestedOrganizationId);

    const { data, error } = await query;
    if (error) throw error;

    console.info("[hr_lookup]", { lookup: purpose === "employee_lookup" ? "employee_departments" : "departments", outcome: "success", status: 200, count: (data || []).length });
    return NextResponse.json({ departments: data || [] });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load departments." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requirePermission(request, MODULE_CODE, "add");

    if ("response" in auth) return auth.response;

    const payload = await request.json().catch(() => ({}));
    const admin = adminClient();
    const organizationScope = await loadActorOrganizationScope(admin, auth);
    const organizationId = resolveWriteOrganizationId(
      organizationScope,
      payload.organization_id
    );
    const departmentName = String(payload.department_name || "").trim();
    const departmentCode = String(payload.department_code || "").trim();
    const status = String(payload.status || "active").trim() || "active";

    if (!organizationId) {
      return NextResponse.json(
        { error: "You cannot create departments outside your organization." },
        { status: 403 }
      );
    }

    if (!departmentName) {
      return NextResponse.json(
        { error: "Department name is required." },
        { status: 400 }
      );
    }

    const { data: duplicate, error: duplicateError } = await admin
      .from("hr_departments")
      .select("id")
      .eq("organization_id", organizationId)
      .ilike("department_name", departmentName)
      .neq("status", "deleted")
      .limit(1)
      .maybeSingle();

    if (duplicateError) throw duplicateError;

    if (duplicate) {
      return NextResponse.json(
        { error: "Department name already exists for this organization." },
        { status: 409 }
      );
    }

    const { data, error } = await admin
      .from("hr_departments")
      .insert({
        organization_id: organizationId,
        department_name: departmentName,
        department_code: departmentCode || null,
        status,
      })
      .select("id")
      .single();

    if (error) throw error;

    await trackHrLabourRecordIfActive(admin, organizationId, "hr_departments", data.id);

    await recordAuditEvent(admin, auth.user, {
      organizationId,
      moduleCode: MODULE_CODE,
      entityType: "hr_department",
      recordId: data.id,
      recordNumber: departmentCode || departmentName,
      action: "create",
      actionCategory: "create",
      activityLabel: "Created Department",
      description: `Created department ${departmentName}.`,
      newValues: { department_name: departmentName, department_code: departmentCode || null, status },
    }, request);

    return NextResponse.json({ department_id: data.id, exact_run_tracking_verified: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to create department." },
      { status: 500 }
    );
  }
}
