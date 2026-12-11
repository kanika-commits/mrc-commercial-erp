import type { OrganizationStorageConfig } from "@/lib/platformOrganizationStorage";

type WorkOrderIdentity = {
  id: string;
  organization_id: string;
};

type StoredWorkOrderDriveFolder = {
  work_order_id: string;
  organization_id: string;
  drive_folder_id: string | null;
  drive_folder_name?: string | null;
  ra_bills_folder_id?: string | null;
  invoices_folder_id?: string | null;
  debit_notes_folder_id?: string | null;
  contractor_docs_folder_id?: string | null;
};

export type WorkOrderDriveRouting = {
  organizationId: string;
  workOrderId: string;
  rootId: string;
  workOrdersParentId: string;
  storedFolder: StoredWorkOrderDriveFolder | null;
};

function clean(value: unknown) {
  return String(value ?? "").trim();
}

/**
 * Resolves Work Order Drive destinations from server-loaded tenant data only.
 * Callers must load the Work Order by id + organization and must never pass a
 * client-selected root or parent folder into this boundary.
 */
export function resolveWorkOrderDriveRouting(input: {
  tenantOrganizationId: string;
  workOrder: WorkOrderIdentity;
  storageConfig: OrganizationStorageConfig | null;
  storedFolder?: StoredWorkOrderDriveFolder | null;
}): WorkOrderDriveRouting {
  const organizationId = clean(input.tenantOrganizationId);
  const workOrderId = clean(input.workOrder?.id);
  if (!organizationId || !workOrderId) {
    throw new Error("A server-resolved organization and Work Order are required for Drive filing.");
  }
  if (clean(input.workOrder.organization_id) !== organizationId) {
    throw new Error("The Work Order is outside the authorized organization.");
  }

  const config = input.storageConfig;
  if (!config || config.organization_id !== organizationId || config.verification_status !== "verified" || !config.verified_at) {
    throw new Error("The organization Drive mapping is missing or not verified.");
  }
  if (config.provider !== "google_drive" && config.provider !== "siteqube_drive") {
    throw new Error("The organization does not have a verified Drive provider.");
  }

  const rootId = clean(config.drive_root_id);
  const workOrdersParentId = clean(config.drive_destination_ids?.work_orders);
  if (!rootId || !workOrdersParentId) {
    throw new Error("The organization Work Order Drive root or destination is missing.");
  }

  const storedFolder = input.storedFolder || null;
  if (storedFolder) {
    if (clean(storedFolder.work_order_id) !== workOrderId || clean(storedFolder.organization_id) !== organizationId) {
      throw new Error("The stored Work Order Drive folder is outside the authorized organization.");
    }
    if (!clean(storedFolder.drive_folder_id)) {
      throw new Error("The stored Work Order Drive folder is missing its folder ID.");
    }
  }

  return { organizationId, workOrderId, rootId, workOrdersParentId, storedFolder };
}
