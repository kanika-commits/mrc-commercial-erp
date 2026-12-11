import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/credit-notes/route.ts", "utf8");
const migration = fs.readFileSync("supabase/migrations/202612090002_disposable_credit_note_audit_tracker_constraint_only.sql", "utf8");

assert.match(migration, /credit_note_audit/);
assert.match(migration, /pg_get_constraintdef\(c\.oid\)/);
assert.doesNotMatch(migration, /create or replace function|create trigger|drop trigger|cleanup_disposable/);
assert.ok(route.indexOf('trackDisposableProcurementRecord(admin(), note.organization_id, "credit_note_audit"') < route.indexOf('.from("credit_notes").update(update)'));
assert.match(route, /eq\("approval_status", "Pending"\)/);
assert.match(route, /existingAudit/);
assert.match(route, /credit_note_audit.*delete/);
assert.match(route, /disposable_procurement_test_records.*delete/);
console.log("Credit Note approval atomicity and tracker contract passed.");
