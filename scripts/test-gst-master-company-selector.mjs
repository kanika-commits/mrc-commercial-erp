import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync("app/settings/purchase-order-masters/gst-registrations/page.tsx", "utf8");
assert.match(page, /key===\"company_id\"\?<select required/);
assert.match(page, /companies\.map\(company=><option key=\{company\.id\} value=\{company\.id\}/);
console.log("GST master company selector checks passed.");
