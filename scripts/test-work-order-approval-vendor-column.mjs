import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/approvals/work-orders/route.ts", "utf8");
const page = fs.readFileSync("app/approvals/work-orders/page.tsx", "utf8");
assert.match(route, /from\("work_order_vendors"\)/);
assert.match(route, /eq\("is_primary", true\)/);
assert.match(route, /vendors\?\.vendor_name/);
assert.match(route, /vendor_name: vendorNameByWorkOrder\.get\(wo\.id\)/);
assert.match(page, />Vendor<\/th>/);
assert.match(page, /wo\.vendor_name/);
console.log("Work Order approval vendor column regression: PASS");
