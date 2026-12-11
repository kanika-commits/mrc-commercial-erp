import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync("lib/disposableGInvoiceRecovery.server.ts", "utf8");
const route = fs.readFileSync("app/api/admin/disposable-g-invoice-recovery/route.ts", "utf8");
assert.match(source, /run_RUNTIME_E2E_G_20261204_1045/);
assert.match(source, /4ff89214-2229-42f9-92ba-9be42d4265b4/);
assert.match(source, /SITEQUBE_TEST_RUNTIME_G_20261201/);
assert.match(source, /approval_status/);
assert.match(source, /itc_status/);
assert.match(source, /disposable_procurement_test_records/);
assert.match(source, /PRESERVED_G_SUBMITTED_INVOICE/);
assert.match(source, /recordAuditEvent/);
assert.match(source, /storage.*pending/si);
assert.match(route, /requirePlatformOwner/);
assert.match(route, /body\.dry_run === true/);
assert.match(route, /body\.execute !== true/);
assert.match(route, /Exact recovery confirmation is required/);
console.log("Disposable G invoice recovery contract: PASS");
