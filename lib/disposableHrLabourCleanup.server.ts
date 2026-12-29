import { createHash } from "node:crypto";
import { deleteDisposableUserRecords, loadDisposableUserRecords } from "@/lib/disposableHrLabourUserTracking.server";

export const HR_LABOUR_DISPOSABLE_FLAG = "SITEQUBE_DISPOSABLE_TESTS_ENABLED";

export const HR_LABOUR_TEST_TABLES = new Set([
  "companies", "sites",
  "hr_departments", "hr_designations", "hr_employees", "hr_employee_company_assignments",
  "employee_documents", "employee_employment_history", "employee_compliance_records",
  "employee_signature_profiles", "employee_attendance_periods", "employee_attendance_day_locks",
  "employee_attendance", "employee_attendance_policies", "employee_attendance_policy_layers",
  "employee_attendance_post_lock_editors", "employee_attendance_daily_submissions",
  "reimbursement_claims", "reimbursement_documents", "reimbursement_status_history",
  "labour_trades", "labour_contractor_profiles", "labour_workers", "labour_deployments",
  "labour_documents", "labour_contractor_documents", "labour_import_batches", "labour_import_rows",
  "labour_attendance_periods", "labour_attendance_day_locks", "labour_attendance",
  "labour_wage_rates", "labour_wage_periods", "labour_wage_lines", "labour_advances",
  "labour_advance_recoveries", "labour_site_in_engineer_assignments", "labour_site_configurations",
  "labour_site_override_authorities", "labour_organization_configurations", "labour_site_approval_layers",
  "labour_site_configuration_events", "labour_site_ins", "labour_daily_submissions",
  "labour_daily_submission_events", "labour_daily_work_engineer_assignments", "labour_worker_rate_overrides",
  "labour_site_attendance_policies", "attendance_historical_access", "labour_attendance_unlock_windows", "labour_work_groups",
  "labour_work_group_members", "labour_daily_work_logs", "labour_photo_evidence", "labour_overtime_requests",
  "labour_attendance_date_documents", "labour_attendance_submission_versions",
  "labour_attendance_submission_version_rows", "labour_attendance_import_batches",
  "labour_attendance_import_rows", "labour_attendance_snapshot_repair_events",
  "work_order_documents", "work_order_items", "work_order_vendors", "work_orders", "work_order_item_masters",
  "work_order_pilot_revisions", "work_order_pilot_revision_items", "work_order_pilot_revision_artifacts",
  "company_gst_registrations", "company_billing_addresses", "site_delivery_locations", "site_contacts", "company_bank_accounts",
  "procurement_address_contacts", "company_po_terms_sections", "company_po_terms_templates",
  "procurement_company_letterhead_versions", "procurement_company_letterheads",
  "vendors", "vendor_contacts", "vendor_bank_accounts", "vendor_documents", "vendor_gstins", "vendor_msme_details",
]);

export const HR_LABOUR_STORAGE_BUCKETS = new Set([
  "employee-documents", "employee-photos", "employee-signatures", "reimbursement-documents", "labour-documents", "work-order-documents", "Vendor-Documents", "procurement-company-letterhead-assets",
]);

export const HR_LABOUR_TEST_MODULES = [
  "hr_employees", "reimbursements", "hr_attendance", "hr_attendance_register",
  "hr_attendance_approval", "hr_employee_attendance_policy", "hr_salary", "labour_workspace", "labour_workers",
  "labour_attendance", "labour_daily_submission", "labour_muster_configuration", "labour_trades", "labour_contractor_profiles", "labour_attendance_unlock",
  "hr_departments", "hr_designations",
  // The Work Order form requires one canonical item master. This single
  // procurement-backed entitlement is cleaned through the same exact run
  // manifest as its Work Order descendants; other procurement modules remain
  // fail-closed until their own provenance is complete.
  "procurement_items",
  "vendors",
] as const;

export const HR_LABOUR_CLEANUP_ORDER = [
  "labour_attendance_snapshot_repair_events", "labour_attendance_submission_version_rows", "labour_attendance_submission_versions",
  "labour_attendance_date_documents", "labour_daily_submission_events", "labour_daily_submissions", "labour_daily_work_engineer_assignments",
  "labour_photo_evidence", "labour_overtime_requests", "labour_daily_work_logs", "labour_attendance", "labour_attendance_day_locks",
  "labour_attendance_periods", "labour_attendance_import_rows", "labour_attendance_import_batches", "labour_advance_recoveries",
  "labour_advances", "labour_wage_lines", "labour_wage_periods", "labour_wage_rates", "labour_worker_rate_overrides",
  "labour_deployments", "labour_documents", "labour_contractor_documents", "labour_workers", "labour_contractor_profiles", "labour_trades",
  "labour_work_group_members", "labour_work_groups", "labour_site_in_engineer_assignments", "labour_site_ins", "labour_site_configuration_events",
  "labour_site_approval_layers", "labour_site_override_authorities", "labour_site_configurations", "labour_organization_configurations",
  "labour_site_attendance_policies", "attendance_historical_access", "employee_attendance_daily_submissions", "employee_attendance", "employee_attendance_day_locks",
  "employee_attendance_periods", "employee_attendance_post_lock_editors", "employee_attendance_policy_layers", "employee_attendance_policies",
  "reimbursement_status_history", "reimbursement_documents", "reimbursement_claims", "employee_documents", "employee_employment_history",
  "employee_compliance_records", "employee_signature_profiles", "hr_employee_company_assignments", "hr_employees", "hr_designations", "hr_departments", "sites", "companies",
  "work_order_documents", "work_order_items", "work_order_vendors", "work_orders",
  "work_order_pilot_revision_artifacts", "work_order_pilot_revision_items", "work_order_pilot_revisions",
  "procurement_company_letterhead_versions", "procurement_company_letterheads",
  "company_po_terms_sections", "company_po_terms_templates", "procurement_address_contacts",
  "site_contacts", "site_delivery_locations", "company_billing_addresses", "company_gst_registrations", "company_bank_accounts",
  "work_order_item_masters",
  "vendor_msme_details", "vendor_gstins", "vendor_documents", "vendor_bank_accounts", "vendor_contacts", "vendors",
] as const;

type Ownership =
  | { strategy: "direct"; column: "organization_id" }
  | { strategy: "parent"; parentTable: string; parentId: string; parentFkColumn: string };

export type HrLabourRecordManifest = {
  table: string; id: string; organizationId: string; runId: string; ownership: Ownership;
};

export type HrLabourStorageManifest = { bucket: string; key: string; organizationId: string; runId: string };

export type HrLabourCleanupSnapshot = {
  runId: string; organizationIds: string[]; records: HrLabourRecordManifest[];
  storage: HrLabourStorageManifest[]; authUserIds: string[]; userRecords: Array<{
    organizationId: string; authUserId: string; resourceType: string; rowId: string;
    createdByRun: boolean; existedBefore: boolean;
  }>; auditRetained: true;
};

function fail(message: string): never { throw new Error(`Disposable HR/Labour cleanup refused: ${message}`); }
function enabled() { return process.env[HR_LABOUR_DISPOSABLE_FLAG] === "true"; }
function isUnavailableMarkerSchemaError(error: any) {
  return ["42703", "PGRST204"].includes(String(error?.code || ""));
}
function safeName(value: string) { return /^[a-z_][a-z0-9_]*$/.test(value); }
function exactOrgPrefix(key: string, organizationId: string, bucket?: string) {
  if (key.startsWith(`${organizationId}/`)) return true;
  // Legacy Work Order uploads use pending/{organization}/{work-order}/...;
  // accept that shape only for the dedicated Work Order bucket and only when
  // both ownership components are explicit.
  if (bucket !== "work-order-documents") return false;
  if (new RegExp(`^pending/${organizationId}/[0-9a-f-]{36}/[^/]+$`, "i").test(key)) return true;
  // Reviewed PDFs created by the structured Work Order draft flow are keyed
  // by the exact Work Order UUID; the parent record remains organization-
  // scoped and is separately verified before cleanup.
  return /^structured-pilot\/[0-9a-f-]{36}\/reviewed-package\.pdf$/i.test(key);
}

export function validateHrLabourManifest(snapshot: HrLabourCleanupSnapshot) {
  if (!snapshot.runId || !/^run_[A-Z0-9_-]+$/.test(snapshot.runId)) fail("invalid run ID");
  if (!snapshot.organizationIds.length) fail("no organization ownership boundary");
  const orgs = new Set(snapshot.organizationIds);
  for (const row of snapshot.records) {
    if (!orgs.has(row.organizationId) || row.runId !== snapshot.runId) fail("record is outside the exact run organizations");
    if (!HR_LABOUR_TEST_TABLES.has(row.table) || !safeName(row.table)) fail(`unsupported table ${row.table}`);
    if (row.ownership.strategy === "parent") {
      if (!HR_LABOUR_TEST_TABLES.has(row.ownership.parentTable) || !safeName(row.ownership.parentTable) || !safeName(row.ownership.parentFkColumn)) fail("unsafe parent ownership metadata");
    } else if (row.ownership.column !== "organization_id") fail("direct ownership must use organization_id");
  }
  for (const row of snapshot.userRecords) {
    if (!orgs.has(row.organizationId) || !row.authUserId || !row.rowId || !row.resourceType) fail("invalid user control-plane manifest row");
    if (row.createdByRun === row.existedBefore) fail("user control-plane row has ambiguous provenance");
  }
  for (const object of snapshot.storage) {
    if (!orgs.has(object.organizationId) || object.runId !== snapshot.runId) fail("storage object is outside the exact run organizations");
    if (!HR_LABOUR_STORAGE_BUCKETS.has(object.bucket) || !exactOrgPrefix(object.key, object.organizationId, object.bucket)) fail("storage object is not exact and organization-scoped");
  }
  return snapshot;
}

export function buildHrLabourCleanupPlan(snapshot: HrLabourCleanupSnapshot, dryRun = false) {
  validateHrLabourManifest(snapshot);
  const digest = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  const operations = [
    ...snapshot.storage.map((object) => ({ kind: "storage_delete" as const, bucket: object.bucket, key: object.key })),
    ...[...snapshot.records].reverse().map((row) => ({ kind: "record_delete" as const, table: row.table, id: row.id, organizationId: row.organizationId, ownership: row.ownership })),
    ...snapshot.authUserIds.map((userId) => ({ kind: "auth_user_delete" as const, userId })),
  ];
  return { dryRun, digest, operations, auditRetained: true as const, organizationShellRetained: true as const };
}

/** Server-only manifest insertion; routes must call this after a successful write. */
export async function recordHrLabourRecord(admin: any, row: HrLabourRecordManifest) {
  validateHrLabourManifest({ runId: row.runId, organizationIds: [row.organizationId], records: [row], storage: [], authUserIds: [], userRecords: [], auditRetained: true });
  const result = await admin.from("disposable_hr_labour_test_records").upsert({
    run_id: row.runId, organization_id: row.organizationId, table_name: row.table, record_id: row.id,
    ownership_strategy: row.ownership.strategy, ownership_column: row.ownership.strategy === "direct" ? row.ownership.column : null,
    parent_table_name: row.ownership.strategy === "parent" ? row.ownership.parentTable : null,
    parent_id: row.ownership.strategy === "parent" ? row.ownership.parentId : null,
    parent_fk_column: row.ownership.strategy === "parent" ? row.ownership.parentFkColumn : null,
  }, { onConflict: "run_id,organization_id,table_name,record_id", ignoreDuplicates: true });
  if (result.error) throw result.error;
}

export async function trackHrLabourRecordIfActive(admin: any, organizationId: string, table: string, id: string) {
  const marker = await admin.from("organizations").select("is_disposable_test,disposable_test_run_id,disposable_test_status").eq("id", organizationId).maybeSingle();
  // Legacy MRC schemas predate disposable-run marker columns. Tracking is
  // optional post-write bookkeeping; do not make an otherwise authorized
  // master-data write fail after the RPC has committed. Disposable runs still
  // fail closed when the marker schema exists, because all marker validation
  // below remains unchanged.
  if (marker.error && ["42703", "PGRST204"].includes(String(marker.error.code || ""))) return;
  if (marker.error) throw marker.error;
  if (!marker.data?.is_disposable_test || marker.data.disposable_test_status !== "active" || !marker.data.disposable_test_run_id) return;
  await recordHrLabourRecord(admin, { table, id, organizationId, runId: marker.data.disposable_test_run_id, ownership: { strategy: "direct", column: "organization_id" } });
}

export async function recordHrLabourStorageObject(admin: any, row: HrLabourStorageManifest) {
  validateHrLabourManifest({ runId: row.runId, organizationIds: [row.organizationId], records: [], storage: [row], authUserIds: [], userRecords: [], auditRetained: true });
  const result = await admin.from("disposable_hr_labour_test_storage_objects").insert({ run_id: row.runId, organization_id: row.organizationId, bucket_id: row.bucket, object_key: row.key });
  if (result.error) throw result.error;
}

export async function trackHrLabourStorageObjectIfActive(admin: any, organizationId: string, bucket: string, key: string) {
  const marker = await admin.from("organizations").select("is_disposable_test,disposable_test_run_id,disposable_test_status").eq("id", organizationId).maybeSingle();
  // Legacy MRC schemas may not have optional disposable-run marker columns.
  // Tracking is post-write bookkeeping; ordinary uploads must remain usable.
  if (marker.error && isUnavailableMarkerSchemaError(marker.error)) return;
  if (marker.error) throw marker.error;
  if (!marker.data?.is_disposable_test || marker.data.disposable_test_status !== "active" || !marker.data.disposable_test_run_id) return;
  await recordHrLabourStorageObject(admin, { bucket, key, organizationId, runId: marker.data.disposable_test_run_id });
}

export async function startHrLabourTest(admin: any, organizationId: string, runId: string, authUserId: string) {
  if (!enabled()) fail(`${HR_LABOUR_DISPOSABLE_FLAG} is not enabled`);
  if (!/^run_[A-Z0-9_-]+$/.test(runId)) fail("invalid run ID");
  const organization = await admin.from("organizations").select("id,code,status,is_disposable_test,disposable_test_run_id,disposable_test_status").eq("id", organizationId).maybeSingle();
  if (organization.error) throw organization.error;
  if (!organization.data || organization.data.status !== "active" || !/^SITEQUBE_TEST_[A-Z0-9_-]+$/.test(String(organization.data.code || ""))) fail("only a named disposable organization may be used");
  const authUser = await admin.auth.admin.getUserById(authUserId);
  if (authUser.error || !authUser.data?.user) fail("the dedicated Auth user could not be verified");
  const existing = await admin.from("user_access_assignments").select("user_id").eq("organization_id", organizationId).eq("user_id", authUserId).limit(1);
  if (existing.error) throw existing.error;
  if (!existing.data?.length) fail("the Auth user has no tenant access assignment");
  if (organization.data.is_disposable_test && organization.data.disposable_test_status !== "cleaned" && organization.data.disposable_test_run_id !== runId) fail("organization already belongs to another disposable run");
  const run = await admin.from("disposable_hr_labour_test_runs").upsert({ run_id: runId, organization_id: organizationId, auth_user_id: authUserId, status: "active" }, { onConflict: "run_id,organization_id" });
  if (run.error) {
    throw run.error;
  }
  const marker = await admin.from("organizations").update({ is_disposable_test: true, disposable_test_run_id: runId, disposable_test_auth_user_id: authUserId, disposable_test_status: "active" }).eq("id", organizationId);
  if (marker.error) throw marker.error;
  return { organizationId, runId, authUserId };
}

export async function prepareHrLabourLookups(admin: any, organizationId: string, runId: string) {
  if (!enabled()) fail(`${HR_LABOUR_DISPOSABLE_FLAG} is not enabled`);
  const marker = await admin.from("organizations").select("id,is_disposable_test,disposable_test_run_id,disposable_test_status").eq("id", organizationId).maybeSingle();
  if (marker.error) throw marker.error;
  if (!marker.data?.is_disposable_test || marker.data.disposable_test_run_id !== runId || marker.data.disposable_test_status !== "active") fail("organization is not the exact active disposable run");
  const existingDepartments = await admin.from("hr_departments").select("id").eq("organization_id", organizationId).neq("status", "deleted");
  const existingDesignations = await admin.from("hr_designations").select("id").eq("organization_id", organizationId).neq("status", "deleted");
  if (existingDepartments.error) throw existingDepartments.error;
  if (existingDesignations.error) throw existingDesignations.error;
  if ((existingDepartments.data || []).length || (existingDesignations.data || []).length) fail("pre-existing HR lookup rows were found; setup refused");
  const department = await admin.from("hr_departments").insert({ organization_id: organizationId, department_name: `Runtime Department ${organizationId.slice(0, 6)}`, department_code: `RUNTIME-${organizationId.slice(0, 4)}`, status: "active" }).select("id").single();
  if (department.error) throw department.error;
  await recordHrLabourRecord(admin, { table: "hr_departments", id: department.data.id, organizationId, runId, ownership: { strategy: "direct", column: "organization_id" } });
  const designation = await admin.from("hr_designations").insert({ organization_id: organizationId, department_id: department.data.id, designation_name: `Runtime Designation ${organizationId.slice(0, 6)}`, designation_code: `RUNTIME-${organizationId.slice(0, 4)}`, status: "active" }).select("id").single();
  if (designation.error) throw designation.error;
  await recordHrLabourRecord(admin, { table: "hr_designations", id: designation.data.id, organizationId, runId, ownership: { strategy: "direct", column: "organization_id" } });
  return { organizationId, runId, departmentId: department.data.id, designationId: designation.data.id };
}

export async function loadHrLabourCleanupSnapshot(admin: any, runId: string, organizationIds: string[], authUserIds: string[]) {
  if (!enabled()) fail(`${HR_LABOUR_DISPOSABLE_FLAG} is not enabled`);
  const runs = await admin.from("disposable_hr_labour_test_runs").select("run_id,organization_id,auth_user_id,status").eq("run_id", runId).in("organization_id", organizationIds);
  if (runs.error) throw runs.error;
  if ((runs.data || []).length !== organizationIds.length || (runs.data || []).some((row: any) => !["active", "cleaning", "cleaned"].includes(row.status))) fail("run is not active, cleaning, or recoverably cleaned for every exact organization");
  const records = await admin.from("disposable_hr_labour_test_records").select("run_id,organization_id,table_name,record_id,ownership_strategy,ownership_column,parent_table_name,parent_id,parent_fk_column").eq("run_id", runId).in("organization_id", organizationIds);
  if (records.error) throw records.error;
  const storage = await admin.from("disposable_hr_labour_test_storage_objects").select("run_id,organization_id,bucket_id,object_key").eq("run_id", runId).in("organization_id", organizationIds);
  if (storage.error) throw storage.error;
  const manifestAuthUserIds = [...new Set([
    ...authUserIds,
    ...(runs.data || []).map((row: any) => row.auth_user_id).filter(Boolean),
  ])];
  const userRecords = [];
  for (const organizationId of organizationIds) {
    const run = (runs.data || []).find((row: any) => row.organization_id === organizationId);
    if (!run?.auth_user_id) fail("run has no exact Auth user ownership");
    const rows = await loadDisposableUserRecords(admin, runId, organizationId, run.auth_user_id);
    userRecords.push(...rows.map((row) => ({ organizationId, authUserId: row.auth_user_id, resourceType: row.resource_type, rowId: row.row_id, createdByRun: row.created_by_run, existedBefore: row.existed_before })));
  }
  const provenCreatedAuthUserIds = [...new Set(userRecords.filter((row) => row.createdByRun && !row.existedBefore).map((row) => row.authUserId))];
  return validateHrLabourManifest({ runId, organizationIds, authUserIds: provenCreatedAuthUserIds, userRecords, auditRetained: true, records: (records.data || []).map((row: any) => ({ table: row.table_name, id: row.record_id, organizationId: row.organization_id, runId: row.run_id, ownership: row.ownership_strategy === "direct" ? { strategy: "direct", column: row.ownership_column } : { strategy: "parent", parentTable: row.parent_table_name, parentId: row.parent_id, parentFkColumn: row.parent_fk_column } })), storage: (storage.data || []).map((row: any) => ({ bucket: row.bucket_id, key: row.object_key, organizationId: row.organization_id, runId: row.run_id })) });
}

async function verifyRecordOwnership(admin: any, row: HrLabourRecordManifest) {
  if (row.ownership.strategy === "direct") {
    const result = await admin.from(row.table).select(`id,${row.ownership.column}`).eq("id", row.id).maybeSingle();
    if (result.error) throw result.error;
    if (!result.data || result.data.organization_id !== row.organizationId) fail(`${row.table}/${row.id} is not owned by the recorded organization`);
    return;
  }
  const child = await admin.from(row.table).select(`id,${row.ownership.parentFkColumn}`).eq("id", row.id).maybeSingle();
  if (child.error) throw child.error;
  if (!child.data || child.data[row.ownership.parentFkColumn] !== row.ownership.parentId) fail(`${row.table}/${row.id} parent ownership changed`);
  const parent = await admin.from(row.ownership.parentTable).select("id,organization_id").eq("id", row.ownership.parentId).maybeSingle();
  if (parent.error) throw parent.error;
  if (!parent.data || parent.data.organization_id !== row.organizationId) fail(`${row.table}/${row.id} parent is outside the recorded organization`);
}

/**
 * Executes only a previously reviewed manifest. There is intentionally no
 * organization-wide delete fallback: every row and storage key is verified
 * before its exact delete, and an error leaves the run in cleaning.
 */
export async function executeHrLabourCleanup(admin: any, runId: string, organizationIds: string[], authUserIds: string[], dryRun = false) {
  if (!enabled()) fail(`${HR_LABOUR_DISPOSABLE_FLAG} is not enabled`);
  const snapshot = await loadHrLabourCleanupSnapshot(admin, runId, organizationIds, authUserIds);
  if (snapshot.userRecords.some((row) => !row.createdByRun || row.existedBefore)) fail("disposable-user manifest contains pre-existing rows; refusing cleanup");
  for (const row of snapshot.records) await verifyRecordOwnership(admin, row);
  const plan = buildHrLabourCleanupPlan(snapshot, dryRun);
  if (dryRun) return plan;

  const mark = await admin.from("disposable_hr_labour_test_runs").update({ status: "cleaning" }).eq("run_id", runId).in("organization_id", organizationIds).in("status", ["active", "cleaning"]);
  if (mark.error) throw mark.error;
  try {
    for (const object of snapshot.storage) {
      const result = await admin.storage.from(object.bucket).remove([object.key]);
      if (result.error) throw result.error;
      const tracked = await admin.from("disposable_hr_labour_test_storage_objects").delete().eq("run_id", runId).eq("organization_id", object.organizationId).eq("bucket_id", object.bucket).eq("object_key", object.key);
      if (tracked.error) throw tracked.error;
    }
    const rank = new Map<string, number>(HR_LABOUR_CLEANUP_ORDER.map((table, index) => [table, index] as [string, number]));
    const records = [...snapshot.records].sort((a, b) => (rank.get(a.table) ?? 999) - (rank.get(b.table) ?? 999));
    for (const row of records) {
      await verifyRecordOwnership(admin, row);
      let deleteQuery = admin.from(row.table).delete().eq("id", row.id);
      if (row.ownership.strategy === "direct") deleteQuery = deleteQuery.eq("organization_id", row.organizationId);
      else deleteQuery = deleteQuery.eq(row.ownership.parentFkColumn, row.ownership.parentId);
      const result = await deleteQuery;
      if (result.error) throw result.error;
      const tracked = await admin.from("disposable_hr_labour_test_records").delete().eq("run_id", runId).eq("organization_id", row.organizationId).eq("table_name", row.table).eq("record_id", row.id);
      if (tracked.error) throw tracked.error;
    }
    const trackedEntitlements = await admin.from("organization_modules").delete().in("organization_id", organizationIds).in("module_code", [...HR_LABOUR_TEST_MODULES]);
    if (trackedEntitlements.error) throw trackedEntitlements.error;
    for (const organizationId of organizationIds) {
      const run = snapshot.userRecords.find((row) => row.organizationId === organizationId);
      if (snapshot.userRecords.some((row) => row.organizationId === organizationId && row.authUserId === run?.authUserId)) {
        if (!run) fail("missing exact user manifest for organization");
        await deleteDisposableUserRecords(admin, { runId, organizationId, authUserId: run.authUserId });
      }
    }
    const users = await Promise.all(snapshot.authUserIds.map((userId) => admin.auth.admin.deleteUser(userId)));
    for (const result of users) if (result.error && result.error.status !== 404 && result.error.code !== "user_not_found") throw result.error;
    const done = await admin.from("disposable_hr_labour_test_runs").update({ status: "cleaned", cleaned_at: new Date().toISOString() }).eq("run_id", runId).in("organization_id", organizationIds);
    if (done.error) throw done.error;
    const marker = await admin.from("organizations").update({ disposable_test_status: "cleaned" }).in("id", organizationIds).eq("disposable_test_run_id", runId);
    if (marker.error) throw marker.error;
    // Keep the shell and run identity, but mark the prior run cleaned so the
    // retained disposable shell can be safely reused with a new run ID.
    return { ...plan, cleaned: true };
  } catch (error) {
    await admin.from("disposable_hr_labour_test_runs").update({ status: "cleaning" }).eq("run_id", runId).in("organization_id", organizationIds);
    throw error;
  }
}
