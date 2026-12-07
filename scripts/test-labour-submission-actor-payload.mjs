import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync("app/api/labour/approvals/route.ts", "utf8");
assert.match(source, /const updatePayload = \{/);
assert.match(source, /\.\.\.actorFields\(access\.auth, "updated"\)/);
assert.match(source, /const insertPayload = \{/);
assert.match(source, /\.\.\.actorFields\(access\.auth, "created"\)/);
assert.match(source, /\.update\(updatePayload\)/);
assert.match(source, /\.insert\(insertPayload\)/);
assert.doesNotMatch(source, /\.insert\(patch\)/);
console.log("Labour submission actor payload regression: PASS");
