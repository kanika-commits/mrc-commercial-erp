import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

describe("Work Order document lifecycle contracts", () => {
  it("keeps legacy pending create and replacement in Supabase Storage", () => {
    const create = read("app/api/work-orders/route.ts");
    const detail = read("app/api/work-orders/[id]/route.ts");
    expect(create).toContain("uploadPendingWorkOrderDocument");
    expect(create).not.toContain("createWorkOrderDriveFolder");
    expect(create).toContain('drive_sync_status: "pending"');
    expect(detail).toContain("uploadPendingWorkOrderDocument");
    expect(detail).not.toContain("uploadDriveFile");
    expect(detail).not.toContain("createWorkOrderDriveFolder");
    expect(detail).toContain("A pending Work Order document cannot already be stored in Google Drive.");
  });

  it("provisions the exact tree only from the approved sync path", () => {
    const approval = read("app/api/work-orders/[id]/route.ts");
    const sync = read("lib/workOrderPilotDriveSync.server.ts");
    const drive = read("src/lib/googleDrive.ts");
    expect(approval).toContain('approval_status: "approved"');
    expect(approval).toContain("syncPilotWorkOrderToDrive(admin, id, scopedWorkOrder.workOrder.organization_id)");
    expect(approval).toContain('Only submitted pending Work Orders can be approved.');
    expect(approval).toContain('.eq("approval_status", "pending")');
    expect(sync).toContain('approval_status || "").toLowerCase() !== "approved"');
    expect(sync).toContain("createWorkOrderDriveFolder");
    expect(drive).toContain('"RA Bills"');
    expect(drive).toContain('"Invoices"');
    expect(drive).toContain('"Debit Notes"');
    expect(drive).toContain('"Contractor Docs"');
  });

  it("keeps approval committed and sync retryable after Drive failure", () => {
    const sync = read("lib/workOrderPilotDriveSync.server.ts");
    expect(sync).toContain('pilot_drive_sync_status: "failed"');
    expect(sync).toContain("retryable: true");
    expect(sync).toContain('current.pilot_drive_sync_status === "succeeded"');
    expect(sync).toContain("pilot_drive_sync_status.eq.failed");
    expect(sync).toContain('function syncPilotWorkOrderToDrive(admin: any, workOrderId: string, organizationId: string)');
    expect(sync).toContain('.eq("organization_id", organizationId)');
  });

  it("hard-deletes pending rejection only with auditable, unambiguous cleanup", () => {
    const route = read("app/api/work-orders/[id]/route.ts");
    expect(route).toContain('approval_status || "").trim().toLowerCase() === "pending"');
    expect(route).toContain("rejectPendingWorkOrder");
    expect(route).toContain('admin.rpc("delete_work_order_atomic"');
    expect(route).toContain("removeWorkOrderStorageObjects");
    expect(route).toContain("external Drive cleanup must be reviewed");
  });

  it("revalidates persisted Drive references before Work Order reads or reuse", () => {
    const helper = read("lib/workOrderDocumentLifecycle.server.ts");
    const documents = read("app/api/work-orders/documents/route.ts");
    const register = read("app/api/work-orders/register/route.ts");
    const sync = read("lib/workOrderPilotDriveSync.server.ts");
    expect(helper).toContain("verifyOrganizationFile");
    expect(helper).toContain("loadVerifiedOrganizationDriveOperations");
    expect(documents).toContain("verifyWorkOrderDriveDocument");
    expect(register).toContain("verifyWorkOrderDriveDocument");
    expect(sync).toContain("verifyWorkOrderDriveDocument");
  });
});
