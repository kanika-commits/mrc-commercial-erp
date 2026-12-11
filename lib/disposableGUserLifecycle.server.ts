export const G_USER_LIFECYCLE_SCOPE = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  runId: "run_RUNTIME_E2E_G_20261204_1045",
  protectedAuthUserIds: ["5a23e835-170e-457c-bdf8-d4d96f35ef7e"],
} as const;

const TYPES = ["profile", "membership", "role_link", "access_assignment", "permission_override"] as const;

export function validateGUserLifecycleRows(rows: Array<any>) {
  for (const row of rows) {
    if (row.organization_id !== G_USER_LIFECYCLE_SCOPE.organizationId || row.run_id !== G_USER_LIFECYCLE_SCOPE.runId) throw new Error("G user lifecycle row is outside exact scope");
    if (G_USER_LIFECYCLE_SCOPE.protectedAuthUserIds.includes(row.auth_user_id)) throw new Error("protected Auth user cannot be tracked");
    if (!TYPES.includes(row.resource_type)) throw new Error("unsupported user lifecycle resource");
    if (!row.row_id || row.created_by_run !== !row.existed_before) throw new Error("user lifecycle provenance is not exclusive");
  }
  return rows;
}

export async function loadGUserLifecycleDryRun(admin: any) {
  const scope = G_USER_LIFECYCLE_SCOPE;
  const run = await admin.from("disposable_procurement_test_runs").select("run_id,organization_id,auth_user_id,status").eq("run_id", scope.runId).eq("organization_id", scope.organizationId).maybeSingle();
  if (run.error) throw run.error;
  if (!run.data || run.data.status !== "active") throw new Error("G exact-run registry is not active");
  // The registry Auth user is the protected control-plane owner for this
  // clone run. Its presence does not represent a synthetic user lifecycle.
  // Synthetic rows referencing protected Auth users remain rejected above.
  const rows = await admin.from("disposable_g_user_lifecycle_records").select("run_id,organization_id,auth_user_id,resource_type,row_id,created_by_run,existed_before").eq("run_id", scope.runId).eq("organization_id", scope.organizationId);
  if (rows.error) throw rows.error;
  validateGUserLifecycleRows(rows.data || []);
  return { dry_run: true, scope, trackedRows: rows.data || [], proposedUserCleanup: { authUsers: [...new Set((rows.data || []).map((r: any) => r.auth_user_id))], controlPlaneRows: rows.data || [], auditRetained: true }, protectedExclusions: { existingGUsers: "excluded until explicitly proven created_by_run", platformOwner: "excluded", superAdmins: "excluded", permissions: "excluded", pairRun: "excluded", otherTenants: "excluded" }, gate: { readyForSyntheticUserAction: rows.data?.length === 0, noSyntheticUserCreated: rows.data?.length === 0 } };
}

export async function reconcileGUserLifecycle(admin: any) {
  const scope = G_USER_LIFECYCLE_SCOPE;
  const authUserId = "b22c4da7-a49c-42d9-87a3-2e26305a1086";
  const email = "runtime.e2e.g.user.20261204.02@siteqube.in";
  if ((scope.protectedAuthUserIds as readonly string[]).includes(authUserId)) throw new Error("protected Auth user cannot be reconciled");
  const [profile, membership, roles, access] = await Promise.all([
    admin.from("profiles").select("id,email,created_at").eq("id", authUserId).maybeSingle(),
    admin.from("organization_memberships").select("id,organization_id,user_id").eq("organization_id", scope.organizationId).eq("user_id", authUserId).maybeSingle(),
    admin.from("user_roles").select("id,organization_id,user_id").eq("organization_id", scope.organizationId).eq("user_id", authUserId),
    admin.from("user_access_assignments").select("id,organization_id,user_id,company_id,site_id").eq("organization_id", scope.organizationId).eq("user_id", authUserId),
  ]);
  for (const result of [profile, membership, roles, access]) if (result.error) throw result.error;
  if (!profile.data || String(profile.data.email).toLowerCase() !== email) throw new Error("exact synthetic G user was not proven");
  if (!membership.data || !roles.data?.length || !access.data?.length) throw new Error("synthetic G user control-plane graph is incomplete");
  const records = [
    { resource_type: "profile", row_id: profile.data.id },
    { resource_type: "membership", row_id: membership.data.id },
    ...(roles.data || []).map((row: any) => ({ resource_type: "role_link", row_id: row.id })),
    ...(access.data || []).map((row: any) => ({ resource_type: "access_assignment", row_id: row.id })),
  ].map((row) => ({ ...row, run_id: scope.runId, organization_id: scope.organizationId, auth_user_id: authUserId, created_by_run: true, existed_before: false }));
  const inserted = await admin.from("disposable_g_user_lifecycle_records").upsert(records, { onConflict: "run_id,organization_id,auth_user_id,resource_type,row_id" });
  if (inserted.error) throw inserted.error;
  return loadGUserLifecycleDryRun(admin);
}
