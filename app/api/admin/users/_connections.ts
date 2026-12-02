type AdminClient = {
  from: (table: string) => any;
};

export type UserConnection = {
  id: string;
  record_type: string;
  status: string;
  organization_id: string | null;
  company_id: string | null;
  site_id: string | null;
  organization_name: string | null;
  company_name: string | null;
  site_name: string | null;
  blocking: boolean;
};

export type UserConnectionInventory = {
  connections: UserConnection[];
  errors: string[];
};

type RawConnection = Omit<UserConnection, "organization_name" | "company_name" | "site_name">;

async function rowsOrEmpty(
  query: PromiseLike<{ data: any[] | null; error: any }>,
  label: string,
  errors: string[],
) {
  try {
    const result = await query;
    if (result.error) {
      errors.push(`${label}: ${result.error.message || "could not be loaded"}`);
      return [];
    }
    return result.data || [];
  } catch (error: any) {
    errors.push(`${label}: ${error.message || "could not be loaded"}`);
    return [];
  }
}

function scope(query: any, organizationIds: string[] | null) {
  return organizationIds ? query.in("organization_id", organizationIds) : query;
}

function connection(
  row: any,
  recordType: string,
  options: { status?: string; blocking: boolean; role?: string } = { blocking: false },
): RawConnection {
  return {
    id: String(row.id),
    record_type: options.role ? `${recordType} — ${options.role}` : recordType,
    status: String(options.status || row.status || "active"),
    organization_id: row.organization_id || null,
    company_id: row.company_id || null,
    site_id: row.site_id || null,
    blocking: options.blocking,
  };
}

export async function loadUserConnections(
  admin: AdminClient,
  userId: string,
  scopedOrganizationIds: string[] | null,
): Promise<UserConnectionInventory> {
  const errors: string[] = [];
  const [siteHr, configurations, overrides, labourApproval, workGroups, dailyEngineer, siteInEngineer, attendanceApproval, postLockEditors, requisitionLayers, accessRows, requisitionSteps] = await Promise.all([
    rowsOrEmpty(scope(admin.from("site_hr_assignments").select("id, organization_id, company_id, site_id, status").eq("user_id", userId), scopedOrganizationIds), "Site HR assignments", errors),
    rowsOrEmpty(scope(admin.from("labour_site_configurations").select("id, organization_id, company_id, site_id, status, site_hr_user_id, pm_user_id").or(`site_hr_user_id.eq.${userId},pm_user_id.eq.${userId}`), scopedOrganizationIds), "Labour site configurations", errors),
    rowsOrEmpty(scope(admin.from("labour_site_override_authorities").select("id, organization_id, company_id, site_id, status").eq("user_id", userId), scopedOrganizationIds), "Labour override authorities", errors),
    rowsOrEmpty(scope(admin.from("labour_site_approval_layers").select("id, organization_id, company_id, site_id, status").eq("approver_user_id", userId), scopedOrganizationIds), "Labour approval assignments", errors),
    rowsOrEmpty(scope(admin.from("labour_work_groups").select("id, organization_id, company_id, site_id, status").eq("engineer_user_id", userId), scopedOrganizationIds), "Labour engineer groups", errors),
    rowsOrEmpty(scope(admin.from("labour_daily_work_engineer_assignments").select("id, organization_id, company_id, site_id, status").eq("engineer_user_id", userId), scopedOrganizationIds), "Daily engineer assignments", errors),
    rowsOrEmpty(scope(admin.from("labour_site_in_engineer_assignments").select("id, organization_id, company_id, site_id, status").eq("engineer_user_id", userId), scopedOrganizationIds), "Site-In engineer assignments", errors),
    rowsOrEmpty(scope(admin.from("employee_attendance_policy_layers").select("id, organization_id, company_id, site_id, status").eq("approver_user_id", userId), scopedOrganizationIds), "Employee attendance approvals", errors),
    rowsOrEmpty(scope(admin.from("employee_attendance_post_lock_editors").select("id, organization_id, company_id, site_id, status").eq("user_id", userId), scopedOrganizationIds), "Attendance post-lock editors", errors),
    rowsOrEmpty(scope(admin.from("purchase_requisition_approval_layers").select("id, organization_id, company_id, site_id, status").eq("approver_user_id", userId), scopedOrganizationIds), "Requisition approval assignments", errors),
    rowsOrEmpty(scope(admin.from("user_access_assignments").select("id, organization_id, company_id, site_id").eq("user_id", userId), scopedOrganizationIds), "User access assignments", errors),
    rowsOrEmpty(admin.from("purchase_requisition_approval_steps").select("id, requisition_id, status").eq("approver_user_id", userId), "Requisition approval steps", errors),
  ]);

  const requisitionIds = Array.from(new Set(requisitionSteps.map((row) => row.requisition_id).filter(Boolean)));
  const requisitions = requisitionIds.length
    ? await rowsOrEmpty(
      scope(admin.from("purchase_requisitions").select("id, organization_id, company_id, site_id").in("id", requisitionIds), scopedOrganizationIds),
      "Requisition approval-step parent scope",
      errors,
    )
    : [];
  const requisitionById = new Map(requisitions.map((row) => [row.id, row]));
  const scopedRequisitionSteps = requisitionSteps
    .map((row) => ({ ...row, ...(requisitionById.get(row.requisition_id) || {}) }))
    .filter((row) => row.organization_id);

  const raw: RawConnection[] = [];
  raw.push(...siteHr.map((row) => connection(row, "Site HR assignment", { blocking: true })));
  raw.push(...configurations.map((row) => connection(row, "Labour site configuration", {
    blocking: true,
    role: row.site_hr_user_id === userId && row.pm_user_id === userId ? "Site HR / Project Manager" : row.site_hr_user_id === userId ? "Site HR" : "Project Manager",
  })));
  raw.push(...overrides.map((row) => connection(row, "Labour override authority", { blocking: true })));
  raw.push(...labourApproval.map((row) => connection(row, "Labour approval assignment", { blocking: true })));
  raw.push(...workGroups.map((row) => connection(row, "Labour engineer group", { blocking: true })));
  raw.push(...dailyEngineer.map((row) => connection(row, "Daily engineer assignment", { blocking: true })));
  raw.push(...siteInEngineer.map((row) => connection(row, "Site-In engineer assignment", { blocking: true })));
  raw.push(...attendanceApproval.map((row) => connection(row, "Employee attendance approval assignment", { blocking: true })));
  raw.push(...postLockEditors.map((row) => connection(row, "Attendance post-lock editor", { blocking: false })));
  raw.push(...requisitionLayers.map((row) => connection(row, "Requisition approval assignment", { blocking: true })));
  raw.push(...scopedRequisitionSteps.map((row) => connection(row, "Requisition approval step", { blocking: true })));
  raw.push(...accessRows.map((row) => connection(row, "User access assignment", { blocking: false })));

  const connectionOrganizationIds = Array.from(new Set(raw.map((row) => row.organization_id).filter((value): value is string => Boolean(value))));
  const companyIds = Array.from(new Set(raw.map((row) => row.company_id).filter((value): value is string => Boolean(value))));
  const siteIds = Array.from(new Set(raw.map((row) => row.site_id).filter((value): value is string => Boolean(value))));
  const [organizations, companies, sites] = await Promise.all([
    connectionOrganizationIds.length ? admin.from("organizations").select("id, name").in("id", connectionOrganizationIds) : { data: [], error: null },
    companyIds.length ? admin.from("companies").select("id, company_name").in("id", companyIds) : { data: [], error: null },
    siteIds.length ? admin.from("sites").select("id, site_name").in("id", siteIds) : { data: [], error: null },
  ]);
  for (const result of [organizations, companies, sites]) if (result.error) throw result.error;
  const organizationNames = new Map<string, string>((organizations.data || []).map((row: any) => [row.id, row.name]));
  const companyNames = new Map<string, string>((companies.data || []).map((row: any) => [row.id, row.company_name]));
  const siteNames = new Map<string, string>((sites.data || []).map((row: any) => [row.id, row.site_name]));

  return {
    connections: raw.map((row) => ({
    ...row,
    organization_name: row.organization_id ? organizationNames.get(row.organization_id) || null : null,
    company_name: row.company_id ? companyNames.get(row.company_id) || null : null,
    site_name: row.site_id ? siteNames.get(row.site_id) || null : null,
    })),
    errors,
  };
}

export function describeBlockingConnections(connections: UserConnection[]) {
  return connections
    .filter((connection) => connection.blocking)
    .map((connection) => {
      const scopeParts = [connection.organization_name, connection.company_name, connection.site_name].filter(Boolean);
      return `${connection.record_type} (${connection.status}${scopeParts.length ? `; ${scopeParts.join(" / ")}` : ""})`;
    });
}
