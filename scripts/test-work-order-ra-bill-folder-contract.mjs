import assert from "node:assert/strict";
import fs from "node:fs";

const sync = fs.readFileSync("lib/workOrderPilotDriveSync.server.ts", "utf8");
const approval = fs.readFileSync("app/api/ra-bills/[id]/route.ts", "utf8");

// A successful retry must persist and verify the complete direct-child hierarchy.
for (const field of [
  "ra_bills_folder_id",
  "invoices_folder_id",
  "debit_notes_folder_id",
  "contractor_docs_folder_id",
]) {
  assert.match(sync, new RegExp(`${field}: createdFolder\\.${field}`));
  assert.match(sync, new RegExp(`storedFolder\\?\\.${field}`));
  assert.match(sync, new RegExp(`folder\\.${field}`));
}
assert.match(sync, /pilot_drive_sync_status === "succeeded"/);
assert.match(sync, /storedFolder = data/);
assert.match(sync, /current\.pilot_drive_sync_status === "succeeded"/);
assert.match(sync, /pilot_drive_sync_status\.eq\.succeeded/);
assert.match(sync, /onConflict: "work_order_id"/);
assert.match(sync, /organization_id: orderForFolder\.organization_id/);

// Approval reads the same saved child ID and is tenant/work-order scoped.
assert.match(approval, /\.from\("work_order_drive_folders"\)/);
assert.match(approval, /ra_bills_folder_id/);
assert.match(approval, /\.eq\("work_order_id", workOrderId\)/);
assert.match(approval, /\.eq\("organization_id", organizationId\)/);
assert.match(approval, /existingFolder\?\.ra_bills_folder_id/);
assert.match(approval, /An organization-owned Work Order RA Bills Drive destination is required/);
assert.match(approval, /targetFolderId: raBillsFolderId/);

// Missing child ID and cross-tenant rows must fail before any Drive upload.
assert.match(approval, /Failed to resolve Work Order Google Drive RA Bills folder/);
assert.match(approval, /hasRABillDocumentOwnership/);
assert.match(approval, /tenant\.organizationId !== raBill\.organization_id/);

console.log("Work Order/RA Bill Drive-folder persistence contract passed.");
