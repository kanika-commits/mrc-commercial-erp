type AdminClient = any;

function missingLinkTable(error: any) {
  return ["42P01", "PGRST205"].includes(error?.code || "");
}

async function sameOrganizationMember(admin: AdminClient, organizationId: string, userId: string) {
  const membership = await admin.from("organization_memberships").select("user_id").eq("organization_id", organizationId).eq("user_id", userId).eq("membership_status", "active").maybeSingle();
  if (membership.error) throw membership.error;
  return Boolean(membership.data);
}

export async function employeeIdsForUser(admin: AdminClient, organizationId: string, userId: string) {
  const link = await admin.from("hr_employee_user_links").select("employee_id").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle();
  if (link.error && !missingLinkTable(link.error)) throw link.error;
  if (link.data?.employee_id) return [link.data.employee_id];
  if (!(await sameOrganizationMember(admin, organizationId, userId))) return [];
  const profile = await admin.from("profiles").select("email").eq("id", userId).maybeSingle();
  if (profile.error) throw profile.error;
  if (!profile.data?.email) return [];
  const employees = await admin.from("hr_employees").select("id").eq("organization_id", organizationId).eq("email", profile.data.email).neq("status", "deleted");
  if (employees.error) throw employees.error;
  return (employees.data || []).map((row: any) => row.id);
}

export async function attachEmployeeIdentity(admin: AdminClient, organizationId: string, employees: any[]) {
  const rows = (employees || []).filter((row: any) => row?.id);
  if (!rows.length) return rows;
  const ids = rows.map((row: any) => row.id);
  const links = await admin.from("hr_employee_user_links").select("employee_id,user_id").eq("organization_id", organizationId).in("employee_id", ids);
  if (links.error && !missingLinkTable(links.error)) throw links.error;
  const linked = new Map((links.data || []).map((row: any) => [row.employee_id, row.user_id]));
  const unresolved = rows.filter((row: any) => !linked.has(row.id) && row.email).map((row: any) => row.email);
  const profiles = unresolved.length ? await admin.from("profiles").select("id,email").in("email", unresolved) : { data: [], error: null };
  if (profiles.error) throw profiles.error;
  const memberIds = (profiles.data || []).map((row: any) => row.id);
  const members = memberIds.length ? await admin.from("organization_memberships").select("user_id").eq("organization_id", organizationId).eq("membership_status", "active").in("user_id", memberIds) : { data: [], error: null };
  if (members.error) throw members.error;
  const activeMembers = new Set((members.data || []).map((row: any) => row.user_id));
  const byEmail = new Map((profiles.data || []).filter((row: any) => activeMembers.has(row.id)).map((row: any) => [String(row.email).toLowerCase(), row.id]));
  return rows.map((row: any) => ({ ...row, user_id: linked.get(row.id) || (row.email ? byEmail.get(String(row.email).toLowerCase()) || null : null) }));
}
