import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202609100006_procurement_po_retire_legacy_template_gate.sql", "utf8");

assert.doesNotMatch(migration, /No Ready default Purchase Order template is configured/, "Live-compatible draft RPC must not retain the obsolete PO-template gate");
assert.match(migration, /resolve_procurement_po_master_snapshot\(/, "Draft RPC must retain the scoped master resolver");
assert.match(migration, /c\.organization_id\s*=\s*p_organization_id/, "Company validation must remain organization-scoped");
assert.match(migration, /s\.organization_id\s*=\s*p_organization_id/, "Site validation must remain organization-scoped");
assert.match(migration, /v\.organization_id\s*=\s*p_organization_id/, "Vendor validation must remain organization-scoped");
assert.match(migration, /standard_terms_template_id/, "Standard Terms validation must remain required");
assert.match(migration, /template_snapshot,/, "Existing PO snapshot columns must remain compatible");
console.log("PASS: PO Letterhead live compatibility preserves scoped masters and removes only the obsolete template gate");
