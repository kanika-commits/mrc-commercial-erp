const RESOURCE_TYPES = ["profile", "membership", "role_link", "access_assignment", "permission_override"] as const;
export type DisposableUserResourceType = (typeof RESOURCE_TYPES)[number];

export type DisposableUserRecord = {
  resourceType: DisposableUserResourceType;
  rowId: string;
  createdByRun: boolean;
  existedBefore: boolean;
};

function fail(message: string): never {
  throw new Error(`Disposable HR/Labour user tracking refused: ${message}`);
}

function validRunId(runId: string) {
  return /^run_[A-Z0-9_-]+$/.test(runId);
}

export function validateDisposableUserRecords(args: {
  runId: string;
  organizationId: string;
  authUserId: string;
  records: DisposableUserRecord[];
}) {
  if (!validRunId(args.runId)) fail("invalid run ID");
  if (!args.organizationId || !args.authUserId) fail("exact organization and Auth user are required");
  for (const record of args.records) {
    if (!RESOURCE_TYPES.includes(record.resourceType)) fail(`unsupported resource type ${record.resourceType}`);
    if (!record.rowId || record.createdByRun === record.existedBefore) fail("each row needs exclusive provenance");
  }
  return args.records;
}

export async function loadDisposableUserRecords(admin: any, runId: string, organizationId: string, authUserId: string) {
  const result = await admin
    .from("disposable_hr_labour_test_user_records")
    .select("run_id,organization_id,auth_user_id,resource_type,row_id,created_by_run,existed_before")
    .eq("run_id", runId)
    .eq("organization_id", organizationId)
    .eq("auth_user_id", authUserId);
  if (result.error) throw result.error;
  return (result.data || []) as Array<{
    run_id: string; organization_id: string; auth_user_id: string;
    resource_type: DisposableUserResourceType; row_id: string;
    created_by_run: boolean; existed_before: boolean;
  }>;
}

export async function recordDisposableUserRecords(admin: any, args: {
  runId: string;
  organizationId: string;
  authUserId: string;
  records: DisposableUserRecord[];
}) {
  validateDisposableUserRecords(args);
  const result = await admin.from("disposable_hr_labour_test_user_records").insert(
    args.records.map((record) => ({
      run_id: args.runId,
      organization_id: args.organizationId,
      auth_user_id: args.authUserId,
      resource_type: record.resourceType,
      row_id: record.rowId,
      created_by_run: record.createdByRun,
      existed_before: record.existedBefore,
    })),
  );
  if (result.error) throw result.error;
}

export async function assertDisposableUserProvisioningBoundary(admin: any, args: {
  runId: string;
  organizationId: string;
  authUserId?: string | null;
}) {
  if (!validRunId(args.runId) || !args.organizationId) fail("exact run and organization are required");
  if (!args.authUserId) return;
  const existing = await loadDisposableUserRecords(admin, args.runId, args.organizationId, args.authUserId);
  if (existing.length) fail("the Auth user is already associated with this run; refusing to overwrite its manifest");
  const rows = await Promise.all([
    admin.from("profiles").select("id").eq("id", args.authUserId).maybeSingle(),
    admin.from("organization_memberships").select("id").eq("organization_id", args.organizationId).eq("user_id", args.authUserId).maybeSingle(),
    admin.from("user_roles").select("id").eq("organization_id", args.organizationId).eq("user_id", args.authUserId),
    admin.from("user_access_assignments").select("id").eq("organization_id", args.organizationId).eq("user_id", args.authUserId),
  ]);
  for (const row of rows) if (row.error) throw row.error;
  if (rows.some((row) => row.data && (Array.isArray(row.data) ? row.data.length : true))) {
    fail("pre-existing control-plane rows found; use a fresh disposable user instead of overwriting them");
  }
}

export async function deleteDisposableUserRecords(admin: any, args: {
  runId: string;
  organizationId: string;
  authUserId: string;
  dryRun?: boolean;
}) {
  const rows = await loadDisposableUserRecords(admin, args.runId, args.organizationId, args.authUserId);
  if (!rows.length) fail("no exact user manifest exists; refusing user cleanup");
  if (rows.some((row) => !row.created_by_run || row.existed_before)) {
    fail("user manifest contains a pre-existing row; refusing cleanup");
  }
  const rank: Record<DisposableUserResourceType, number> = {
    access_assignment: 0,
    permission_override: 1,
    role_link: 2,
    membership: 3,
    profile: 4,
  };
  const ordered = [...rows].sort((a, b) => rank[a.resource_type] - rank[b.resource_type]);
  const operations = ordered.map((row) => ({
    kind: "user_record_delete" as const,
    resourceType: row.resource_type,
    rowId: row.row_id,
    organizationId: args.organizationId,
    authUserId: args.authUserId,
  }));
  if (args.dryRun) return operations;
  const tables: Record<DisposableUserResourceType, string> = {
    access_assignment: "user_access_assignments",
    permission_override: "user_permissions",
    role_link: "user_roles",
    membership: "organization_memberships",
    profile: "profiles",
  };
  for (const row of ordered) {
    const query = admin.from(tables[row.resource_type]).delete().eq("id", row.row_id);
    const scoped = row.resource_type === "profile"
      ? query.eq("id", args.authUserId)
      : query.eq("organization_id", args.organizationId).eq("user_id", args.authUserId);
    const permissionScoped = row.resource_type === "permission_override"
      ? query.eq("id", row.row_id).eq("user_id", args.authUserId)
      : scoped;
    const result = await permissionScoped;
    if (result.error) throw result.error;
    const tracked = await admin.from("disposable_hr_labour_test_user_records").delete()
      .eq("run_id", args.runId).eq("organization_id", args.organizationId).eq("resource_type", row.resource_type).eq("row_id", row.row_id);
    if (tracked.error) throw tracked.error;
  }
  return operations;
}
