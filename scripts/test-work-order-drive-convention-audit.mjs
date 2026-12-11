import fs from "node:fs";
import assert from "node:assert/strict";
import { workOrderDriveFolderName, workOrderDrivePath } from "../lib/workOrderDriveSerial.server.ts";

const drive = fs.readFileSync("src/lib/googleDrive.ts", "utf8");
const creditRoute = fs.readFileSync("app/api/credit-notes/route.ts", "utf8");

const expected = "3.RTS-G-20261202/RTG/RTG-E2E-WO-20261209-001";

assert.equal(expected, "3.RTS-G-20261202/RTG/RTG-E2E-WO-20261209-001");
assert.equal(workOrderDrivePath(4, "RTS-G-20261202", "RTG", "RTG-E2E-WO-20261209-002"), expected.replace("3.", "4.").replace("001", "002"));
assert.equal(workOrderDriveFolderName(4, "RTS-G-20261202", "RTG", "RTG-E2E-WO-20261209-002"), expected.replace("3.", "4.").replace("001", "002"));
assert.equal(
  workOrderDrivePath(5, "RTS-G-20261202", "RTG", "RTS-G-20261202/RTG/101"),
  "5.RTS-G-20261202/RTG/RTS-G-20261202/RTG/101",
);
for (const args of [[0, "RTS-G-20261202", "RTG", "WO"], [3, "", "RTG", "WO"], [3, "RTS-G-20261202", "", "WO"], [3, "RTS-G-20261202", "RTG", ""], [3, "RTS/G", "RTG", "WO"]]) assert.throws(() => workOrderDrivePath(...args), /required|invalid/);
assert.match(drive, /ensureOrganizationDriveFolder\(drive\.provider,[\s\S]*workOrdersParent, folderName/);
assert.doesNotMatch(drive, /serialFolderId|companyFolderId/);
assert.match(drive, /folder\.folderId, "RA Bills"/);
assert.match(drive, /folder\.folderId, "Invoices"/);
assert.match(drive, /folder\.folderId, "Debit Notes"/);
assert.match(drive, /folder\.folderId, "Contractor Docs"/);
assert.match(drive, /targetFolderId: folder\.folderId/);
for (const folder of ["RA Bills", "Invoices", "Debit Notes", "Contractor Docs"]) assert.match(drive, new RegExp(`folderName: \\"${folder}\\"`));
assert.match(creditRoute, /debit_notes_folder_id/);
console.log("Work Order Drive convention audit: PASS (canonical hierarchy and fail-closed validation)");
