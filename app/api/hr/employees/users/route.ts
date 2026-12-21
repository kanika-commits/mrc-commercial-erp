import { NextResponse } from "next/server";
import {
  canAccessHrEmployee,
  HR_EMPLOYEES_MODULE_CODE,
  hrAdminClient,
  requireHrTenantPermission,
} from "@/app/api/hr/employees/_shared";

const MODULE_CODE = HR_EMPLOYEES_MODULE_CODE;

export async function GET(request: Request) {
  try {
    const access = await requireHrTenantPermission(request, MODULE_CODE, "view");
    if ("response" in access) return access.response;
    const { admin, auth, tenant } = access;

    const { searchParams } = new URL(request.url);
    const employeeId = searchParams.get("employee_id")?.trim();

    if (!employeeId) {
      return NextResponse.json({ error: "Employee id is required." }, { status: 400 });
    }

    const { data: employee, error: employeeError } = await admin
      .from("hr_employees")
      .select("id, organization_id, company_id, site_id, email")
      .eq("id", employeeId)
      .eq("organization_id", tenant.organizationId)
      .neq("status", "deleted")
      .maybeSingle();

    if (employeeError) throw employeeError;

    if (!employee) {
      return NextResponse.json({ error: "Employee was not found." }, { status: 404 });
    }

    if (!(await canAccessHrEmployee(admin, auth, employee, tenant.organizationId))) {
      return NextResponse.json(
        { error: "You do not have access to this employee." },
        { status: 403 },
      );
    }

    const [{ data: accessRows, error: accessError }, { data: membershipRows, error: membershipError }] = await Promise.all([
      admin
        .from("user_access_assignments")
        .select("user_id")
        .eq("organization_id", employee.organization_id),
      admin
        .from("organization_memberships")
        .select("user_id")
        .eq("organization_id", employee.organization_id)
        .eq("membership_status", "active"),
    ]);

    if (accessError) throw accessError;
    if (membershipError) throw membershipError;

    const userIds = Array.from(
      new Set([
        ...(accessRows || []).map((row) => row.user_id),
        ...(membershipRows || []).map((row) => row.user_id),
      ].filter(Boolean)),
    ) as string[];

    // Include the explicitly linked user even when legacy/global access
    // assignments do not list that user. The link is still constrained to
    // this employee and organization, so this does not broaden tenant scope.
    const { data: scopedLinks, error: scopedLinksError } = await admin
      .from("hr_employee_user_links")
      .select("user_id")
      .eq("organization_id", employee.organization_id)
      .eq("employee_id", employee.id);
    if (scopedLinksError && !["42P01", "PGRST205"].includes(scopedLinksError.code || "")) {
      throw scopedLinksError;
    }
    for (const row of scopedLinks || []) {
      if (row.user_id && !userIds.includes(row.user_id)) userIds.push(row.user_id);
    }

    if (employee.email && userIds.length > 0) {
      const { data: matchingProfile, error: matchingProfileError } = await admin
        .from("profiles")
        .select("id")
        .eq("email", employee.email)
        .in("id", userIds)
        .maybeSingle();
      if (matchingProfileError) throw matchingProfileError;
      if (matchingProfile?.id && !userIds.includes(matchingProfile.id)) {
        userIds.push(matchingProfile.id);
      }
    }

    if (userIds.length === 0) {
      return NextResponse.json({ users: [] });
    }

    const [profiles, userRoles, roles] = await Promise.all([
      admin
        .from("profiles")
        .select("id, email, full_name, status")
        .in("id", userIds)
        .or("status.eq.active")
        .order("email", { ascending: true }),
      admin
        .from("user_roles")
        .select("user_id, role_id, organization_id")
        .in("user_id", userIds),
      admin
        .from("roles")
        .select("id, role_name, role_code")
        .order("role_name"),
    ]);

    if (profiles.error) throw profiles.error;
    if (userRoles.error) throw userRoles.error;
    if (roles.error) throw roles.error;

    // Use the same organization-scoped mapping that populated the candidate
    // users above. Re-resolving each profile independently can disagree with
    // User Access when a user has legacy links or multiple tenant records.
    const linkedEmployeeByUserId = new Map<string, string>(
      (scopedLinks || [])
        .filter((row: any) => row.user_id && row.employee_id)
        .map((row: any) => [row.user_id, row.employee_id]),
    );
    const roleSummaryByUserId = new Map<string, string>();
    const roleById = new Map(
      (roles.data || []).map((role: any) => [role.id, role]),
    );
    const relevantRoleIdsByUserId = new Map<string, Set<string>>();
    for (const row of userRoles.data || []) {
      if (row.organization_id && row.organization_id !== employee.organization_id) continue;
      const roleIds = relevantRoleIdsByUserId.get(row.user_id) || new Set<string>();
      roleIds.add(row.role_id);
      relevantRoleIdsByUserId.set(row.user_id, roleIds);
    }
    for (const row of userRoles.data || []) {
      if (!(relevantRoleIdsByUserId.get(row.user_id)?.has(row.role_id))) continue;
      const role = roleById.get(row.role_id);
      const label = role?.role_name || role?.role_code;
      if (!label) continue;
      const current = roleSummaryByUserId.get(row.user_id) || "";
      roleSummaryByUserId.set(row.user_id, current ? `${current}, ${label}` : label);
    }

    return NextResponse.json({
      users: (profiles.data || []).map((profile) => ({
        ...profile,
        linked_employee_id: linkedEmployeeByUserId.get(profile.id) || null,
        role_summary: roleSummaryByUserId.get(profile.id) || null,
      })),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load ERP users." },
      { status: 500 },
    );
  }
}
