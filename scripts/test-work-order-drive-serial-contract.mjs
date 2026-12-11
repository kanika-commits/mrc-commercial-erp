import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202611280003_work_order_drive_serials.sql", "utf8");
const serial = fs.readFileSync("lib/workOrderDriveSerial.server.ts", "utf8");
const drive = fs.readFileSync("src/lib/googleDrive.ts", "utf8");
const sync = fs.readFileSync("lib/workOrderPilotDriveSync.server.ts", "utf8");
const create = fs.readFileSync("app/api/work-orders/route.ts", "utf8");

assert.match(migration, /drive_serial_no bigint/);
assert.match(migration, /organization_work_order_drive_sequences/);
assert.match(migration, /for update/);
assert.match(migration, /where id = p_work_order_id and organization_id = p_organization_id/);
assert.match(migration, /on conflict \(organization_id\) do nothing/);
assert.match(migration, /unique index if not exists work_orders_organization_drive_serial_uidx/);
assert.match(migration, /revoke all on function public\.allocate_work_order_drive_serial/);
assert.match(serial, /workOrderDrivePath/);
assert.match(create, /allocateWorkOrderDriveSerial\(admin, organizationId, workOrder\.id\)/);
assert.match(sync, /allocateWorkOrderDriveSerial\(admin, resolvedOrganizationId, workOrderId\)/);
assert.match(drive, /createWorkOrderDriveFolder\(\n  serialNo: number,/);
assert.match(drive, /workOrderDrivePath\(serialNo, siteCode, companyCode, woNumber\)/);
assert.match(drive, /verifyOrganizationFolder/);
assert.match(sync, /downloadDriveFile/);
assert.match(sync, /desiredHash/);
assert.match(sync, /provider\.deleteFile/);
assert.match(sync, /stored Work Order Drive folder does not match/);
assert.match(sync, /provider\.verifyOrganizationFolder/);
assert.match(sync, /pilot_drive_sync_status === "running"/);
console.log("Work Order Drive serial, naming, isolation, and content-replacement contract passed.");
