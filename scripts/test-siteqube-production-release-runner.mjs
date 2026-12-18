import assert from "node:assert/strict";
import fs from "node:fs";

const runner = fs.readFileSync("scripts/run-siteqube-production-release-999ab61b.sh", "utf8");
const order = ["202612180004", "202612180002", "202612180003", "202612180001"];
let previous = -1;
for (const migration of order) {
  const index = runner.indexOf(migration);
  assert.ok(index > previous, `${migration} order`);
  previous = index;
}
assert.match(runner, /SITEQUBE_APPLY.*!=.*1/);
assert.match(runner, /SITEQUBE_PRODUCTION_APPROVED.*YES/);
assert.match(runner, /202612010020|202609100016|100_|99_|38cdbfc1/);
assert.match(runner, /unexpected migration dependency/);
console.log("SiteQube candidate release runner safeguards: PASS");
