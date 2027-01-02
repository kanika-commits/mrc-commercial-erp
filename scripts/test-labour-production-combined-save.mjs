import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync("app/labour/workers/[id]/page.tsx", "utf8");
const route = fs.readFileSync("app/api/labour/workers/[id]/deployments/route.ts", "utf8");
assert.match(page, /assignmentChanged && nextRate !== currentRate/);
assert.match(page, /return saveDeployment\(combinedRate\)/);
assert.match(page, /rate_change: rateChange/);
assert.match(route, /hasLabourPermission\(access, "labour_workers", "change_rate"\)/);
assert.match(fs.readFileSync("app/api/labour/_shared.ts", "utf8"), /module_code === "\*" && permission\.action_code === "\*"/);
assert.match(route, /rpc\("manage_labour_work_atomic"/);
assert.match(route, /p_assignment: insertPayload/);
assert.match(route, /p_rate_change:/);
assert.match(route, /organization_id: worker\.organization_id/);
console.log("Production Labour combined-save rules: PASS");
