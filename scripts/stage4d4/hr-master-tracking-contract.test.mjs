import assert from "node:assert/strict";
import fs from "node:fs";

for (const [file, table, responseKey] of [
  ["app/api/hr/departments/route.ts", "hr_departments", "department_id"],
  ["app/api/hr/designations/route.ts", "hr_designations", "designation_id"],
]) {
  const source = fs.readFileSync(file, "utf8");
  assert.match(source, /trackHrLabourRecordIfActive/);
  assert.match(source, new RegExp(`trackHrLabourRecordIfActive\\(admin, organizationId, "${table}"`));
  assert.match(source, new RegExp(`${responseKey}: data\\.id`));
  assert.match(source, /exact_run_tracking_verified: true/);
}
console.log("HR master tracking contract passed.");
