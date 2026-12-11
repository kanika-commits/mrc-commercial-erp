import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/procurement/purchase-queue/route.ts", "utf8");
assert.match(
  route,
  /items:purchase_requisition_items!purchase_requisition_items_requisition_org_fk\(/,
  "Purchase Queue must select the organization-scoped requisition-item relationship explicitly",
);
assert.doesNotMatch(
  route,
  /items:purchase_requisition_items\(line_key/,
  "Purchase Queue must not rely on an ambiguous implicit relationship",
);
assert.match(
  route,
  /\.in\("procurement_flow", \["billing_engineer", "standard"\]\)/,
  "Purchase Queue must include both supported requisition flows",
);
assert.match(
  route,
  /purchase_order:procurement_purchase_orders!procurement_po_items_purchase_order_org_fk!inner\(/,
  "Purchase Queue must use the organization-scoped purchase-order relationship explicitly",
);
console.log("Purchase Queue relationship checks passed.");
