import { applyOrganizationScope, isGlobalScope, loadActorOrganizationScope } from "@/lib/serverOrganizationScope";
import { loadActorAssignments } from "../_shared";

export async function accessibleDailyRows(admin: any, auth: any, statuses: string[]) {
  const organizationScope = await loadActorOrganizationScope(admin, auth);
  const pageSize = 1000;
  let rows: any[] = [];

  for (let offset = 0; ; offset += pageSize) {
    let query = admin
      .from("employee_attendance_daily_submissions")
      .select("*, companies(company_name, company_code), sites(site_name, site_code)")
      .in("status", statuses)
      .order("attendance_date", { ascending: false })
      .order("submitted_at", { ascending: true, nullsFirst: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    query = applyOrganizationScope(query, organizationScope);
    if (!query) return [];
    const { data, error } = await query;
    if (error) throw error;
    const page = data || [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  const isPlatformOwnerOrSuperAdmin = auth.roleCodes?.some((roleCode: string) => ["platform_owner", "super_admin"].includes(roleCode));
  if (!isGlobalScope(organizationScope) && !isPlatformOwnerOrSuperAdmin) {
    const assignments = await loadActorAssignments(admin, auth.user.id);
    const explicitSiteIds = new Set(assignments.rows.map((assignment: any) => assignment.site_id).filter(Boolean));
    rows = rows.filter((row: any) => explicitSiteIds.size
      ? explicitSiteIds.has(row.site_id)
      : assignments.rows.some((assignment: any) =>
        (!assignment.organization_id || assignment.organization_id === row.organization_id) &&
        (!assignment.company_id || assignment.company_id === row.company_id) &&
        (!assignment.site_id || assignment.site_id === row.site_id),
      ));
  }
  return rows;
}
