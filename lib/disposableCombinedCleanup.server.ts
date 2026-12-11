import {
  executeDisposableProcurementCleanup,
  loadDisposableProcurementCleanupSnapshot,
} from "@/lib/disposableProcurementCleanup.server";
import {
  executeHrLabourCleanup,
  loadHrLabourCleanupSnapshot,
  HR_LABOUR_TEST_MODULES,
} from "@/lib/disposableHrLabourCleanup.server";

/**
 * Work Order item masters (`work_order_item_masters`) are tracked by the shared
 * HR/Work Order manifest;
 * all other Procurement assignment rows do not yet have an exact-run entitlement
 * manifest. Keep this list explicit and fail closed if one is enabled.
 */
export const PROCUREMENT_ENTITLEMENT_CODES = [
  "purchase_requisitions",
  "purchase_requisition_approval",
  "procurement_purchase_queue",
  "procurement_purchase_orders",
  "procurement_goods_receipts",
  "procurement_inventory",
  "procurement_purchase_order_approval",
  "purchase_requisition_approval_configuration",
] as const;

export async function assertCombinedCleanupBoundary(
  admin: any,
  organizationId: string,
  runId: string,
) {
  const result = await admin
    .from("organization_modules")
    .select("module_code, enabled")
    .eq("organization_id", organizationId)
    .in("module_code", [...PROCUREMENT_ENTITLEMENT_CODES]);
  if (result.error) throw result.error;
  const enabled = (result.data || []).filter((row: any) => row.enabled === true);
  if (enabled.length) {
    throw new Error(
      `Combined disposable cleanup refused: procurement entitlements lack exact-run provenance (${enabled.map((row: any) => row.module_code).join(", ")}).`,
    );
  }
  // Validate the procurement manifest and dependent storage snapshot before a
  // run can ever be treated as cleanup-safe. This is read-only and deliberately
  // runs even when no procurement entitlement is enabled, so enabling cannot
  // outrun provenance/cleanup coverage.
  const snapshot = await loadDisposableProcurementCleanupSnapshot(admin, organizationId, runId);
  if (snapshot.untrackedDependents.length) {
    throw new Error(
      `Combined disposable cleanup refused: untracked procurement dependents exist (${snapshot.untrackedDependents.map((row: any) => `${row.table}:${row.id}`).join(", ")}).`,
    );
  }
  return {
    organizationId,
    runId,
    procurementEntitlements: [],
    hrLabourEntitlements: [...HR_LABOUR_TEST_MODULES],
    procurementSnapshot: snapshot,
  };
}

/**
 * Executes the two record domains in dependency-safe order. Procurement runs
 * first while the disposable organization marker is active; HR/vendor cleanup
 * follows and finalizes the shared run. Procurement assignment rows are
 * deliberately refused until their own entitlement manifest exists.
 */
export async function executeCombinedDisposableCleanup(
  admin: any,
  args: {
    organizationId: string;
    runId: string;
    authUserIds: string[];
    dryRun?: boolean;
  },
) {
  await assertCombinedCleanupBoundary(admin, args.organizationId, args.runId);
  await loadDisposableProcurementCleanupSnapshot(admin, args.organizationId, args.runId);
  await loadHrLabourCleanupSnapshot(admin, args.runId, [args.organizationId], args.authUserIds);
  if (args.dryRun) return { dryRun: true, organizationId: args.organizationId, runId: args.runId };

  const procurement = await executeDisposableProcurementCleanup(admin, args.organizationId, args.runId);
  const hrLabour = await executeHrLabourCleanup(admin, args.runId, [args.organizationId], args.authUserIds);
  return { organizationId: args.organizationId, runId: args.runId, procurement, hrLabour };
}
