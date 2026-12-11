import assert from "node:assert/strict";
import fs from "node:fs";

const tracking = fs.readFileSync("supabase/migrations/202611300001_disposable_procurement_test_tracking.sql", "utf8");
const lifecycle = fs.readFileSync("lib/disposableOrganizationTestLifecycle.ts", "utf8");
const cleanup = fs.readFileSync("lib/disposableProcurementCleanup.server.ts", "utf8");

const graph = [
  "purchase_requisitions", "purchase_requisition_items", "purchase_requisition_item_approved_makes",
  "purchase_requisition_events", "purchase_requisition_documents", "purchase_requisition_activity_events",
  "purchase_requisition_approval_configurations", "purchase_requisition_approval_layers",
  "purchase_requisition_approval_configuration_events", "purchase_requisition_approval_steps",
  "purchase_requisition_line_approval_state", "purchase_requisition_line_approval_steps",
  "procurement_purchase_orders", "procurement_purchase_order_items", "procurement_purchase_order_events",
  "procurement_purchase_order_documents", "procurement_goods_receipts", "procurement_goods_receipt_items",
  "procurement_goods_receipt_events", "procurement_goods_receipt_documents",
  "procurement_goods_receipt_verified_values", "procurement_inventory_balances",
  "procurement_inventory_movements", "procurement_material_issues", "procurement_material_issue_items",
  "procurement_material_issue_events",
];

for (const table of graph) {
  assert.match(tracking, new RegExp(`'${table}'`), `tracking allowlist missing ${table}`);
  assert.match(tracking, new RegExp(`'${table}'`), `tracking trigger allowlist missing ${table}`);
  assert.match(lifecycle, new RegExp(`"${table}"`), `cleanup order missing ${table}`);
  assert.match(cleanup, new RegExp(`"${table}"`), `cleanup direct-table coverage missing ${table}`);
}
assert.match(tracking, /foreach table_name in array/);
assert.match(tracking, /create trigger trg_track_disposable_procurement_test_row/);

for (const bucket of [
  "purchase-requisition-documents", "procurement-company-letterhead-assets",
  "procurement-po-template-documents", "invoice-documents", "payment-documents",
  "ra-bill-documents", "debit-note-documents", "credit-note-documents",
]) assert.match(cleanup, new RegExp(`"${bucket}"`), `storage cleanup missing ${bucket}`);

assert.match(cleanup, /isDisposableOrganization/);
assert.match(cleanup, /disposable_test_run_id/);
assert.match(cleanup, /organizationId, runId/);
assert.match(lifecycle, /snapshot\.untrackedDependents\.length/);
assert.match(lifecycle, /object\.runId !== run\.runId/);
assert.match(lifecycle, /object\.key\.startsWith\(`\$\{run\.organizationId\}\/`\)/);

console.log("Disposable procurement graph provenance and cleanup coverage: PASS");
