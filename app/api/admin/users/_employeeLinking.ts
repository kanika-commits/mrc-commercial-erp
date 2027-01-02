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
  selectedOrganizationIds?: string[] | null,
) {
  const organizationIds = (selectedOrganizationIds?.length ? selectedOrganizationIds : actorOrganizationIds) || [];
  if (organizationIds.length === 0) return [];

  let employeeQuery = admin
    .from("hr_employees")
    // The applied HR phase-1 schema does not expose an employee user_id link.
    // Keep the optional selector compatible with that schema; link mutation
    // paths still validate explicitly when a future schema provides it.
    .select("id, organization_id, employee_code, employee_name, department_id, site_id, status")
    .eq("status", "active")
    .order("employee_name");

  employeeQuery = employeeQuery.in("organization_id", organizationIds);

  const { data: employees, error: employeeError } = await employeeQuery;
  if (employeeError) throw employeeError;
  let linksQuery = admin.from("hr_employee_user_links").select("employee_id,user_id,organization_id");
  linksQuery = linksQuery.in("organization_id", organizationIds);
  const { data: links, error: linksError } = await linksQuery;
  if (linksError && !["42P01", "PGRST205"].includes(linksError.code || "")) throw linksError;
  const linkByEmployee = new Map<string, any>((links || []).map((link: any) => [link.employee_id, link]));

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
      user_id: linkByEmployee.get(employee.id)?.user_id || null,
      already_linked: Boolean(linkByEmployee.get(employee.id)),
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

  const organizationIds = (input.selectedOrganizationIds?.length ? input.selectedOrganizationIds : input.actorOrganizationIds) || [];
  if (organizationIds.length === 0) {
    return { error: "An explicit organization is required for platform-owner employee linking.", status: 400 } as const;
  }
  employeeQuery = employeeQuery.in("organization_id", organizationIds);

  const { data: employee, error: employeeError } = await employeeQuery.maybeSingle();
  if (employeeError) throw employeeError;

  if (!employee) {
    return { error: "Selected active employee was not found or is outside your scope.", status: 404 } as const;
  }

  const { data: employeeLink, error: employeeLinkError } = await admin
    .from("hr_employee_user_links")
    .select("user_id")
    .eq("organization_id", employee.organization_id)
    .eq("employee_id", employee.id)
    .maybeSingle();
  if (employeeLinkError && !["42P01", "PGRST205"].includes(employeeLinkError.code || "")) throw employeeLinkError;
  if (employeeLink?.user_id && employeeLink.user_id !== input.userId) return { error: "This employee is already linked to another ERP user.", status: 409 } as const;
  const { data: duplicateLink, error: duplicateLinkError } = await admin
    .from("hr_employee_user_links")
    .select("employee_id")
    .eq("organization_id", employee.organization_id)
    .eq("user_id", input.userId)
    .neq("employee_id", employee.id)
    .maybeSingle();
  if (duplicateLinkError && !["42P01", "PGRST205"].includes(duplicateLinkError.code || "")) throw duplicateLinkError;
  if (duplicateLink) return { error: "This ERP user is already linked to another active employee.", status: 409 } as const;

  const selectedOrganizationIds = (input.selectedOrganizationIds || []).filter(Boolean);
  if (selectedOrganizationIds.length > 0 && !selectedOrganizationIds.includes(employee.organization_id)) {
    return { error: "Selected employee is outside the explicitly selected organization.", status: 403 } as const;
  }

  return { employee } as const;
}

export async function loadLinkedEmployeeForUser(
  admin: AdminClient,
  userId: string,
  actorOrganizationIds: string[] | null,
  selectedOrganizationIds?: string[] | null,
): Promise<any> {
  const organizationIds = (selectedOrganizationIds?.length ? selectedOrganizationIds : actorOrganizationIds) || [];
  if (organizationIds.length === 0) return null;

  const directEmployee = await admin.from("hr_employees")
    .select("id, organization_id, company_id, site_id, employee_code, employee_name, email, status")
    .eq("user_id", userId).in("organization_id", organizationIds).maybeSingle();
  if (directEmployee.error) throw directEmployee.error;
  if (directEmployee.data) return directEmployee.data;

  let linkQuery = admin.from("hr_employee_user_links").select("employee_id,organization_id").eq("user_id", userId);
  linkQuery = linkQuery.in("organization_id", organizationIds);
  const { data: link, error: linkError } = await linkQuery.maybeSingle();
  if (linkError && !["42P01", "PGRST205"].includes(linkError.code || "")) throw linkError;
  if (link?.employee_id) {
    const employee = await admin.from("hr_employees").select("id, organization_id, company_id, site_id, employee_code, employee_name, email, status").eq("id", link.employee_id).eq("organization_id", link.organization_id).maybeSingle();
    if (employee.error) throw employee.error;
    return employee.data || null;
  }
  const profile = await loadProfileForAudit(admin, userId);
  if (!profile?.email) return null;
  let fallback = admin.from("hr_employees").select("id, organization_id, company_id, site_id, employee_code, employee_name, email, status").eq("email", profile.email).eq("status", "active");
  fallback = fallback.in("organization_id", organizationIds);
  const { data, error } = await fallback.maybeSingle();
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
    input.selectedOrganizationIds,
  );

  if (!nextEmployeeId) {
    if (!currentEmployee) return { linked_employee_id: null, link_changed: false } as const;
    const removed = await admin.from("hr_employee_user_links").delete().eq("organization_id", currentEmployee.organization_id).eq("employee_id", currentEmployee.id).eq("user_id", input.userId);
    if (removed.error) throw removed.error;
    return { linked_employee_id: null, link_changed: true } as const;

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

  const saved = await admin.from("hr_employee_user_links").upsert({ organization_id: nextEmployee.organization_id, employee_id: nextEmployee.id, user_id: input.userId, created_by: auth.user.id, updated_at: new Date().toISOString() }, { onConflict: "organization_id,employee_id" }).select("employee_id").single();
  if (saved.error) throw saved.error;
  return { linked_employee_id: saved.data.employee_id, link_changed: true } as const;

}
