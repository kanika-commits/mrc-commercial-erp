import fs from "node:fs";
import assert from "node:assert/strict";

const route = fs.readFileSync("app/api/admin/disposable-procurement-tests/[runId]/cleanup/route.ts", "utf8");

assert.match(route, /loadHrLabourCleanupSnapshot\(platformAdminClient\(\), runId, \[organizationId\]/,
  "the supported procurement dry run must load the exact HR/Labour snapshot");
assert.match(route, /hrLabourSnapshot/, "the dry-run response must expose HR/Labour coverage evidence");
assert.match(route, /hrLabourSnapshot, preserved/, "the success response must include HR/Labour coverage before the plan");
assert.match(route, /const combinedSnapshot = \{ \.\.\.snapshot, hrLabourSnapshot \}/, "the canonical snapshot must expose HR/Labour coverage");
assert.match(route, /snapshot: combinedSnapshot/, "the response snapshot must be the combined evidence object");
assert.match(route, /snapshot: combinedSnapshot,\n\s+hrLabourSnapshot,/, "the refusal response must retain HR/Labour evidence");

console.log("Combined disposable dry-run coverage contract passed.");
