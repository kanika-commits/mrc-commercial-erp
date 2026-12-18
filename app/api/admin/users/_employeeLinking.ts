import { insertErpAuditLog } from "@/lib/serverAudit";

type AdminClient = any;
type PermissionContext = { user: any };

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function profileLabel(profile: any, userId?: string | null) {
  return profile?.email || profile?.full_name || userId || "ERP profile";
}

export async function loadEmployeeLinkOptions(
  admin: AdminClient,
  actorOrganizationIds: string[] | null,
  currentUserId?: string | null,
) {
  let employeeQuery = admin
    .from("hr_employees")
    // The applied HR phase-1 schema does not expose an employee user_id link.
    // Keep the optional selector compatible with that schema; link mutation
    // paths still validate explicitly when a future schema provides it.
    .select("id, organization_id, employee_code, employee_name, department_id, site_id, status")
    .eq("status", "active")
    .order("employee_name");

  if (actorOrganizationIds?.length) {
    employeeQuery = employeeQuery.in("organization_id", actorOrganizationIds);
  }

  const { data: employees, error: employeeError } = await employeeQuery;
  if (employeeError) throw employeeError;

  const departmentIds = Array.from(
    new Set((employees || []).map((employee: any) => employee.department_id).filter(Boolean)),
  );
  const { data: departments, error: departmentError } = departmentIds.length
    ? await admin
        .from("hr_departments")
        .select("id, department_name")
        .in("id", departmentIds)
    : { data: [], error: null };

  if (departmentError) throw departmentError;

  const siteIds = Array.from(
    new Set((employees || []).map((employee: any) => employee.site_id).filter(Boolean)),
  );
  const { data: sites, error: siteError } = siteIds.length
    ? await admin.from("sites").select("id, site_name, site_code").in("id", siteIds)
    : { data: [], error: null };

  if (siteError) throw siteError;

  const departmentById = new Map(
    (departments || []).map((department: any) => [department.id, department.department_name]),
  );
  const siteById = new Map(
    (sites || []).map((site: any) => [site.id, site.site_name || site.site_code || null]),
  );

  return (employees || []).map((employee: any) => {
    return {
      id: employee.id,
      organization_id: employee.organization_id,
      employee_code: employee.employee_code,
      employee_name: employee.employee_name,
      department_name: departmentById.get(employee.department_id) || null,
      site_name: siteById.get(employee.site_id) || null,
      user_id: null,
      already_linked: false,
      selectable: true,
    };
  });
}

async function loadProfileForAudit(admin: AdminClient, userId?: string | null) {
  if (!userId) return null;
  const { data, error } = await admin
    .from("profiles")
    .select("id, email, full_name, status")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  return data || null;
}

function profileAuditValue(profile: any) {
  if (!profile) return null;
  return {
    id: profile.id,
    email: profile.email || null,
    full_name: profile.full_name || null,
    status: profile.status || null,
  };
}

export async function validateEmployeeCanLinkToUser(
  admin: AdminClient,
  input: {
    employeeId?: string | null;
    userId: string;
    actorOrganizationIds: string[] | null;
    selectedOrganizationIds?: string[] | null;
  },
) {
  const employeeId = text(input.employeeId);
  if (!employeeId) {
    return { error: "Linked Employee is required.", status: 400 } as const;
  }

  let employeeQuery = admin
    .from("hr_employees")
    .select("id, organization_id, company_id, site_id, employee_code, employee_name, email, status")
    .eq("id", employeeId)
    .eq("status", "active");

  if (input.actorOrganizationIds?.length) {
    employeeQuery = employeeQuery.in("organization_id", input.actorOrganizationIds);
  }

  const { data: employee, error: employeeError } = await employeeQuery.maybeSingle();
  if (employeeError) throw employeeError;

  if (!employee) {
    return { error: "Selected active employee was not found or is outside your scope.", status: 404 } as const;
  }

  const selectedOrganizationIds = (input.selectedOrganizationIds || []).filter(Boolean);
  if (!input.actorOrganizationIds?.length && selectedOrganizationIds.length === 0) {
    return { error: "An explicit organization is required for platform-owner employee linking.", status: 400 } as const;
  }
  if (selectedOrganizationIds.length > 0 && !selectedOrganizationIds.includes(employee.organization_id)) {
    return { error: "Selected employee is outside the explicitly selected organization.", status: 403 } as const;
  }

  const profile = await loadProfileForAudit(admin, input.userId);
  if (!profile?.email) return { error: "The ERP user has no email for email-backed employee linking.", status: 400 } as const;

  const { data: duplicate, error: duplicateError } = await admin
    .from("hr_employees")
    .select("id, employee_code, employee_name")
    .ilike("email", profile.email)
    .neq("id", employee.id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (duplicateError) throw duplicateError;
  if (duplicate) return { error: "This ERP user is already linked to another active employee by email.", status: 409 } as const;

  return { employee } as const;
}

export async function loadLinkedEmployeeForUser(
  admin: AdminClient,
  userId: string,
  actorOrganizationIds: string[] | null,
): Promise<any> {
  const profile = await loadProfileForAudit(admin, userId);
  if (!profile?.email) return null;
  let query = admin
    .from("hr_employees")
    .select("id, organization_id, company_id, site_id, employee_code, employee_name, email, status")
    .eq("email", profile.email)
    .eq("status", "active");
  if (actorOrganizationIds?.length) query = query.in("organization_id", actorOrganizationIds);
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data || null;
}

export async function setUserEmployeeLink(
  admin: AdminClient,
  request: Request,
  auth: PermissionContext,
  input: {
    userId: string;
    employeeId?: string | null;
    actorOrganizationIds: string[] | null;
    requireEmployee?: boolean;
    selectedOrganizationIds?: string[] | null;
  },
) {
  const nextEmployeeId = text(input.employeeId);

  if (input.requireEmployee && !nextEmployeeId) {
    return { error: "Linked Employee is required.", status: 400 } as const;
  }

  const currentEmployee = await loadLinkedEmployeeForUser(
    admin,
    input.userId,
    input.actorOrganizationIds,
  );

  if (!nextEmployeeId) {
    if (!currentEmployee) return { linked_employee_id: null, link_changed: false } as const;
    return { error: "Email-backed employee links cannot be removed without a dedicated link column; no employee data was changed.", status: 409 } as const;

  }

  const validation = await validateEmployeeCanLinkToUser(admin, {
    employeeId: nextEmployeeId,
    userId: input.userId,
    actorOrganizationIds: input.actorOrganizationIds,
    selectedOrganizationIds: input.selectedOrganizationIds,
  });

  if ("error" in validation) return validation;

  const nextEmployee = validation.employee;
  if (currentEmployee?.id === nextEmployee.id) {
    return { linked_employee_id: nextEmployee.id, link_changed: false } as const;
  }

  return { error: "Only existing email-backed employee links can be preserved until the dedicated link schema is available; no employee data was changed.", status: 409 } as const;

}
