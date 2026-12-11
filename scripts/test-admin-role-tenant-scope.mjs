import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/admin/roles/route.ts", "utf8");

assert.match(
  route,
  /const organizationId = \(permission as any\)\.tenantContext\?\.organizationId \|\| null;/,
  "role creation must preserve tenant hostname scope for platform owners",
);

console.log("admin role tenant-scope coverage passed");
