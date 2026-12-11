import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync("app/api/procurement/requisitions/route.ts", "utf8");

assert.match(
  source,
  /line_actionable: Boolean\(state\?\.approval_status === "pending" && currentStep\?\.status === "pending" && \(currentStep\?\.approver_user_id === auth\.user\.id \|\| isApprovalAdmin\)\)/,
  "tenant-bound super admins and platform owners must see actionable pending lines",
);
assert.match(source, /const isApprovalAdmin = auth\.isGlobalAccess === true \|\| \(auth\.roleCodes \|\| \[\]\)\.includes\("super_admin"\) \|\| \(auth\.roleCodes \|\| \[\]\)\.includes\("platform_owner"\)/);
console.log("Procurement approval queue global-actor mapping passed");
