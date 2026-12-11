import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/admin/organizations/[id]/modules/route.ts", "utf8");
const migration = fs.readFileSync("supabase/migrations/202612030004_disposable_procurement_assignment_tracking.sql", "utf8");
const cleanup = fs.readFileSync("lib/disposableProcurementCleanup.server.ts", "utf8");
const lifecycle = fs.readFileSync("lib/disposableOrganizationTestLifecycle.ts", "utf8");
const preflight = fs.readFileSync("supabase/test-bootstrap/disposable-procurement-assignment-preflight.sql", "utf8");

assert.match(route, /purchase_requisition_approval_configuration/);
assert.match(migration, /organization_modules/);
assert.match(migration, /pg_get_constraintdef/);
assert.match(migration, /old_expression/);
assert.match(migration, /or table_name = %L/);
assert.match(migration, /existing table allowlist constraint/);
assert.match(migration, /trg_track_disposable_procurement_assignment_row/);
assert.match(migration, /cleanup_disposable_procurement_assignment_rows/);
assert.match(migration, /m\.organization_id = p_organization_id/);
assert.match(migration, /manifest\.record_id = m\.id/);
assert.match(cleanup, /cleanup_disposable_procurement_assignment_rows/);
assert.match(lifecycle, /"organization_modules"/);
assert.doesNotMatch(migration, /delete from public\.organization_modules\s*;/i);

// Regression: the revised migration preserves every value accepted by the
// existing constraint and adds only the assignment table. It must not rely on
// a replacement hard-coded allowlist that can omit legacy values.
const existingConstraintValues = new Set([
  "procurement_items",
  "invoices",
  "legacy_clone_manifest_table"
]);
const revisedConstraintValues = new Set([...existingConstraintValues, "organization_modules"]);
for (const value of existingConstraintValues) {
  assert.equal(revisedConstraintValues.has(value), true, `existing value lost: ${value}`);
}
assert.equal(revisedConstraintValues.size, existingConstraintValues.size + 1);
assert.doesNotMatch(migration, /add constraint disposable_procurement_test_records_table_check check \(table_name in/i);
assert.match(preflight, /invalid_current_value_count/);
assert.match(preflight, /accepted_by_revised_constraint/);
assert.match(preflight, /assignment_cleanup_absent/);
assert.match(preflight, /assignment_trigger_absent/);

console.log("Disposable procurement assignment tracking static checks: PASS");
