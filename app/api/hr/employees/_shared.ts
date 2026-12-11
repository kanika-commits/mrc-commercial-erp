import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { requirePermission, type ServerPermissionContext } from "@/lib/serverPermissions";
import {
  isGlobalScope,
  isInOrganizationScope,
  loadActorOrganizationScope,
} from "@/lib/serverOrganizationScope";

export const HR_EMPLOYEES_MODULE_CODE = "hr_employees";

export async function requireHrTenantPermission(request: Request, moduleCode: string, actionCode: string) {
  const auth = await requirePermission(request, moduleCode, actionCode);
  if ("response" in auth) return auth;
  const admin = hrAdminClient();
  const tenant = auth.tenantContext;
  if (!tenant) {
    return {
      response: NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 }),
    } as const;
  }
  return { auth, admin, tenant } as const;
}

export function hrAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

export async function loadActorAssignments(
  admin: ReturnType<typeof hrAdminClient>,
  userId: string,
) {
  const { data, error } = await admin
    .from("user_access_assignments")
    .select("company_id, site_id")
    .eq("user_id", userId);

  if (error) throw error;

  return {
    companyIds: Array.from(
      new Set((data || []).map((row) => row.company_id).filter(Boolean)),
    ) as string[],
    siteIds: Array.from(
      new Set((data || []).map((row) => row.site_id).filter(Boolean)),
    ) as string[],
  };
}

export async function canAccessHrEmployee(
  admin: ReturnType<typeof hrAdminClient>,
  auth: ServerPermissionContext,
  employee: {
    organization_id?: string | null;
    company_id?: string | null;
    site_id?: string | null;
  },
  trustedOrganizationId?: string | null,
) {
  if (trustedOrganizationId && employee.organization_id !== trustedOrganizationId) return false;
  const organizationScope = await loadActorOrganizationScope(admin, auth);

  if (!isInOrganizationScope(organizationScope, employee.organization_id)) {
    return false;
  }

  if (isGlobalScope(organizationScope)) {
    return true;
  }

  const assignments = await loadActorAssignments(admin, auth.user.id);

  if (
    assignments.siteIds.length > 0 &&
    (!employee.site_id || !assignments.siteIds.includes(employee.site_id))
  ) {
    return false;
  }

  if (
    assignments.siteIds.length === 0 &&
    assignments.companyIds.length > 0 &&
    (!employee.company_id || !assignments.companyIds.includes(employee.company_id))
  ) {
    return false;
  }

  return true;
}

export async function resolveCurrentLinkedEmployee(
  request: Request,
  moduleCode = HR_EMPLOYEES_MODULE_CODE,
  actionCode = "view",
) {
  const auth = await requirePermission(request, moduleCode, actionCode);

  if ("response" in auth) return auth;

  const admin = hrAdminClient();
  const { data: employee, error } = await admin
    .from("hr_employees")
    .select(
      "id, organization_id, company_id, site_id, employee_code, employee_name, email, phone, personal_email, personal_phone, date_of_birth, gender, nationality, father_name, mother_name, spouse_name, blood_group, marital_status, current_address, permanent_address, current_address_line1, current_address_line2, current_address_city, current_address_state, current_address_country, current_address_pin_code, permanent_address_line1, permanent_address_line2, permanent_address_city, permanent_address_state, permanent_address_country, permanent_address_pin_code, emergency_contact_name, emergency_contact_phone, emergency_contact_relationship, remarks, department_id, designation_id, reporting_manager_id, date_of_joining, employment_type, shift, confirmation_date, notice_period_from, notice_period_to, resignation_date, date_of_exit, exit_remark, status",
    )
    .eq("email", auth.user.email || "")
    .eq("status", "active")
    .maybeSingle();

  if (error) throw error;

  if (!employee) {
    return {
      response: NextResponse.json(
        { error: "No linked active employee was found for the current user." },
        { status: 404 },
      ),
    } as const;
  }

  if (!(await canAccessHrEmployee(admin, auth, employee))) {
    return {
      response: NextResponse.json(
        { error: "You do not have access to this employee." },
        { status: 403 },
      ),
    } as const;
  }

  return { auth, admin, employee } as const;
}
