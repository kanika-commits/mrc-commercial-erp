import assert from "node:assert/strict";
import fs from "node:fs";

const lifecycle = fs.readFileSync("lib/disposableOrganizationTestLifecycle.ts", "utf8");
const cleanup = fs.readFileSync("lib/disposableProcurementCleanup.server.ts", "utf8");
const migration = fs.readFileSync("supabase/migrations/202612030006_preserve_g_submitted_invoice_cleanup.sql", "utf8");

assert.match(lifecycle, /PRESERVED_G_SUBMITTED_INVOICE/);
assert.match(lifecycle, /isPreservedGSubmittedInvoice/);
assert.match(lifecycle, /!isPreservedGSubmittedInvoice\(item\)/);
assert.match(cleanup, /preservedRecords: records\.filter\(isPreservedGSubmittedInvoice\)/);
assert.match(migration, /protected_invoice uuid := '1ef78f2c-84f3-4b90-bf64-bd2564f32c0a'/);
assert.match(migration, /not \(t\.id=protected_invoice/);
assert.match(migration, /not \(t\.invoice_id=protected_invoice/);
assert.match(migration, /preserved_invoice_id/);
assert.match(migration, /p_run_id='run_RUNTIME_PAIR_20261202'/);
assert.match(migration, /not exists \(select 1 from public\.disposable_procurement_test_records/);
assert.match(lifecycle, /PROCUREMENT_CLEANUP_ORDER/);
assert.match(cleanup, /storageObjects/);

console.log("Protected G submitted-invoice cleanup parity: PASS");
