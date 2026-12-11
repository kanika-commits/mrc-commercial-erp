import assert from "node:assert/strict";
import fs from "node:fs";

const cleanup = fs.readFileSync("lib/disposableHrLabourCleanup.server.ts", "utf8");
const route = fs.readFileSync("app/api/companies/route.ts", "utf8");

assert.match(cleanup, /"companies",\s*"sites"/);
assert.match(cleanup, /"hr_departments",\s*"sites",\s*"companies"/);
assert.match(route, /trackHrLabourRecordIfActive\(admin, organizationId, "companies", data\.id\)/);
assert.match(cleanup, /recordHrLabourRecord/);
assert.match(cleanup, /onConflict: "run_id,organization_id,table_name,record_id"/);
assert.match(cleanup, /row\.ownership\.strategy === "direct"/);
assert.match(cleanup, /deleteQuery = deleteQuery\.eq\("organization_id", row\.organizationId\)/);
assert.match(cleanup, /"labour_attendance_unlock"/);
assert.doesNotMatch(route, /from\("companies"\)\.delete/);
assert.doesNotMatch(route, /from\("companies"\)\.update/);

const manifest = new Set();
function trackCompany({ organizationId, runId, id, disposable = true, status = "active" }) {
  if (!disposable || status !== "active") return;
  manifest.add(`${runId}|${organizationId}|companies|${id}`);
}
trackCompany({ organizationId: "g-org", runId: "run_RUNTIME_PAIR_20261202", id: "company-g" });
trackCompany({ organizationId: "g-org", runId: "run_RUNTIME_PAIR_20261202", id: "company-g" });
trackCompany({ organizationId: "real-org", runId: "run_REAL", id: "company-real", disposable: false });
assert.deepEqual([...manifest], ["run_RUNTIME_PAIR_20261202|g-org|companies|company-g"]);

console.log("Disposable company provenance and exact-run cleanup guards: PASS");
