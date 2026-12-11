type AdminClient = { from: (table: string) => any };

// These are the action codes already used by the clone's HR/Phase 1 routes and
// migrations. They are intentionally explicit: an assignment never becomes a
// wildcard or a global permission grant.
export const ORGANIZATION_SUPER_ADMIN_MODULE_ACTIONS: Record<string, string[]> = {
  companies: ["view", "add", "edit", "delete"],
  sites: ["view", "add", "edit", "delete"],
  users: ["view", "add", "edit", "delete"],
  tenant_branding: ["view", "edit"],
  roles: ["view", "add"],
  permissions: ["view", "edit"],
  work_orders: ["view", "add", "edit", "delete", "approve", "reject"],
  work_order_forms: ["view", "add", "edit"],
  wo_approval: ["view", "approve", "reject"],
  hr_employees: ["view", "add", "edit", "delete", "upload", "export"],
  reimbursements: ["view", "add", "edit", "delete", "upload", "submit", "approve", "reject", "mark_paid", "export"],
  hr_attendance: ["view", "add", "edit", "submit", "export"],
  hr_attendance_register: ["view"],
  hr_attendance_approval: ["view", "approve", "reject"],
  hr_employee_attendance_policy: ["view", "add", "edit"],
  hr_salary: ["view", "add", "edit", "delete"],
  procurement_items: ["view", "add", "edit", "delete", "export"],
  procurement_purchase_orders: ["view", "add", "edit", "approve", "reject", "export"],
  procurement_purchase_queue: ["view", "take_up"],
  procurement_goods_receipts: ["view", "add", "edit", "approve", "export"],
  procurement_inventory: ["view", "add", "edit", "approve", "export"],
  // The approval page is a presentation of the Purchase Orders permission
  // model, so it receives the same approval-capable action set.
  procurement_purchase_order_approval: ["view", "approve", "reject"],
  vendors: ["view", "add", "edit", "delete"],
  labour_workspace: ["view"],
  labour_workers: ["view", "add", "edit", "delete", "upload", "import", "export"],
  labour_attendance: ["view", "add", "edit", "submit", "export"],
  labour_daily_submission: ["view", "submit", "pm_approve", "pm_send_back", "ho_approve", "ho_send_back", "final_override", "export"],
  labour_muster_configuration: ["view", "edit_site_responsibility", "edit_attendance_policy", "assign_override_authority", "export"],
  // Finance assignments are tenant-scoped. These explicit actions are seeded
  // only on the selected organization's Super Admin role; they are not a
  // wildcard and do not grant access to real organizations implicitly.
  ra_bills: ["view", "add", "edit", "delete", "approve", "reject"],
  ra_bill_forms: ["view", "add", "edit"],
  ra_approval: ["view", "approve", "reject"],
  invoices: ["view", "add", "edit", "delete", "approve", "reject", "itc_claim"],
  itc_claims: ["view", "approve", "reject"],
  payments: ["view", "add", "edit", "delete"],
  debit_notes: ["view", "add", "edit", "delete", "approve", "reject"],
  credit_notes: ["view", "add", "edit", "delete", "approve", "reject"],
};

export async function ensureOrganizationSuperAdminRoleAssignment(
  admin: AdminClient,
  organizationId: string,
  userId: string,
  roleId: string,
) {
  const role = await admin.from("roles")
    .select("id,organization_id,role_code,status")
    .eq("id", roleId).eq("organization_id", organizationId)
    .eq("role_code", "super_admin").eq("status", "active").maybeSingle();
  if (role.error) throw role.error;
  if (!role.data) throw new Error("Tenant Super Admin role is not owned by the organization.");

  const assignments = await admin.from("user_roles")
    .select("id,organization_id").eq("user_id", userId).eq("role_id", roleId);
  if (assignments.error) throw assignments.error;
  if ((assignments.data || []).some((row: { organization_id?: string | null }) => row.organization_id && row.organization_id !== organizationId)) {
    throw new Error("The Super Admin role is already assigned to another organization.");
  }
  if ((assignments.data || []).some((row: { organization_id?: string | null }) => row.organization_id === organizationId)) return;

  const legacy = (assignments.data || []).find((row: { id?: string; organization_id?: string | null }) => row.organization_id == null);
  if (legacy) {
    const update = await admin.from("user_roles").update({ organization_id: organizationId }).eq("id", legacy.id);
    if (update.error) throw update.error;
    return;
  }
  const insert = await admin.from("user_roles").insert({ user_id: userId, role_id: roleId, organization_id: organizationId });
  if (insert.error) throw insert.error;
}

export async function ensureOrganizationSuperAdminModulePermissions(
  admin: AdminClient,
  organizationId: string,
  moduleCode: string,
  requestedActions?: string[],
) {
  const configuredActions = ORGANIZATION_SUPER_ADMIN_MODULE_ACTIONS[moduleCode] || [];
  const actions = requestedActions
    ? requestedActions.filter((action) => configuredActions.includes(action))
    : configuredActions;
  if (actions.length === 0) return;

  const roles = await admin
    .from("roles")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("role_code", "super_admin")
    .eq("status", "active");
  if (roles.error) throw roles.error;

  for (const role of roles.data || []) {
    for (const actionCode of actions) {
      const existing = await admin
        .from("role_permissions")
        .select("role_id")
        .eq("organization_id", organizationId)
        .eq("role_id", role.id)
        .eq("module_code", moduleCode)
        .eq("action_code", actionCode)
        .maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data) {
        const update = await admin
          .from("role_permissions")
          .update({ allowed: true })
          .eq("organization_id", organizationId)
          .eq("role_id", role.id)
          .eq("module_code", moduleCode)
          .eq("action_code", actionCode);
        if (update.error) throw update.error;
      } else {
        const insert = await admin.from("role_permissions").insert({
          organization_id: organizationId,
          role_id: role.id,
          module_code: moduleCode,
          action_code: actionCode,
          allowed: true,
        });
        if (insert.error) throw insert.error;
      }
    }
  }
}
