/** Tenant-scoped admin connection inventory.  This intentionally returns
 * metadata only; callers must not use it as an authorization bypass. */
export async function loadUserConnections(admin: any, userId: string, organizationIds: string[] | null) {
  const tables = [
    ["site_hr_assignments", "user_id"], ["labour_site_configurations", "user_id"],
    ["labour_site_override_authorities", "user_id"], ["labour_site_approval_layers", "approver_user_id"],
    ["labour_work_groups", "engineer_user_id"], ["labour_daily_work_engineer_assignments", "engineer_user_id"],
    ["labour_site_in_engineer_assignments", "engineer_user_id"], ["employee_attendance_policy_layers", "approver_user_id"],
    ["employee_attendance_post_lock_editors", "user_id"], ["purchase_requisition_approval_layers", "approver_user_id"],
    ["user_access_assignments", "user_id"], ["purchase_requisition_approval_steps", "approver_user_id"],
  ] as const;
  const connections: Array<{ table: string; row: any }> = [];
  const errors: Array<{ table: string; message: string }> = [];
  for (const [table, column] of tables) {
    let query = admin.from(table).select("*").eq(column, userId);
    if (organizationIds) query = query.in("organization_id", organizationIds);
    const { data, error } = await query;
    if (error) {
      errors.push({ table, message: error.message || "Unable to inspect connection." });
      continue;
    }
    for (const row of data || []) connections.push({ table, row });
  }
  const ids = (field: string) => Array.from(new Set(connections.map(({ row }) => row[field]).filter(Boolean)));
  const [organizations, companies, sites] = await Promise.all([
    ids("organization_id").length ? admin.from("organizations").select("id,name").in("id", ids("organization_id")) : { data: [], error: null },
    ids("company_id").length ? admin.from("companies").select("id,company_name").in("id", ids("company_id")) : { data: [], error: null },
    ids("site_id").length ? admin.from("sites").select("id,site_name").in("id", ids("site_id")) : { data: [], error: null },
  ]);
  for (const result of [organizations, companies, sites]) if (result.error) errors.push(result.error.message || "Unable to resolve connection names.");
  const names = (rows: any[]) => new Map((rows || []).map((row: any) => [row.id, row.name || row.company_name || row.site_name]));
  const orgNames = names(organizations.data); const companyNames = names(companies.data); const siteNames = names(sites.data);
  return { connections: connections.map((entry) => ({ ...entry, organization_name: orgNames.get(entry.row.organization_id) || null, company_name: companyNames.get(entry.row.company_id) || null, site_name: siteNames.get(entry.row.site_id) || null })), errors };
}

export function describeBlockingConnections(result: Awaited<ReturnType<typeof loadUserConnections>>) {
  return result.connections.map(({ table, row }) => `${table}:${row.id || row.user_id || "linked"}`);
}
