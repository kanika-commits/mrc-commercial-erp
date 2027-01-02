export type MembershipStatusRow = {
  user_id?: string | null;
  membership_status?: string | null;
};
export type LinkedEmployeeStatusRow = { user_id?: string | null; organization_id?: string | null; employee_status?: string | null };

/** Effective access for the already-authorized organization scope. */
export function effectiveOrganizationAccessStatus(
  rows: MembershipStatusRow[],
  userId: string,
  linkedEmployees: LinkedEmployeeStatusRow[] = [],
): "active" | "inactive" | "no_access" {
  const scopedRows = rows.filter((row) => row.user_id === userId);
  if (scopedRows.length === 0) return "no_access";
  if (linkedEmployees.some((row) => row.user_id === userId && String(row.employee_status || "").toLowerCase() === "inactive")) return "inactive";
  return scopedRows.some(
    (row) => row.user_id === userId && String(row.membership_status || "").toLowerCase() === "active",
  ) ? "active" : "inactive";
}
