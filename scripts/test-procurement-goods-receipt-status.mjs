import assert from "node:assert/strict";
import fs from "node:fs";

const status = fs.readFileSync("lib/procurement/goodsReceiptStatus.ts", "utf8");
const list = fs.readFileSync("app/api/procurement/goods-receipts/route.ts", "utf8");
const detail = fs.readFileSync("app/api/procurement/goods-receipts/purchase-orders/[id]/route.ts", "utf8");
const page = fs.readFileSync("app/store/goods-receipts/page.tsx", "utf8");

assert.match(status, /finalized_received_quantity/);
assert.match(status, /finalized_rejected_quantity/);
assert.match(status, /finalized_hold_quantity/);
assert.match(status, /receipt_in_progress/);
assert.match(list, /classifyGoodsReceiptStatus\(items, draftCount\)/);
assert.match(detail, /classifyGoodsReceiptStatus\(/);
assert.match(page, /row\.receipt_status === "partially_received"\)\.length/);
assert.match(page, /row\.receipt_status === "not_received" \|\| row\.receipt_status === "receipt_in_progress"/);
assert.doesNotMatch(page, /receipt_status === "partially_received" \|\| row\.receipt_status === "receipt_in_progress"/);

console.log("Goods receipt status rules: PASS");
