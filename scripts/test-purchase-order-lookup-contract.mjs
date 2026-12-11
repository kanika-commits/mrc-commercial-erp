import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/procurement/purchase-orders/lookups/route.ts", "utf8");
assert.match(route, /items:purchase_requisition_items!purchase_requisition_items_requisition_org_fk\(/);
assert.match(route, /\.in\("procurement_flow", \["billing_engineer", "standard"\]\)/);
assert.match(route, /purchase_order:procurement_purchase_orders!procurement_po_items_purchase_order_org_fk!inner\(/);
console.log("Purchase Order lookup contract checks passed.");
