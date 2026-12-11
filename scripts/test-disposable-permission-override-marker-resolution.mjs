import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync("app/api/admin/users/[id]/route.ts", "utf8");

assert.match(source, /from\("organizations"\)[\s\S]*?select\("id, is_disposable_test, disposable_test_run_id, disposable_test_status"\)/);
assert.match(source, /marker\.disposable_test_run_id === run\.run_id/);
assert.match(source, /if \(markerMatches\.length === 1\) return markerMatches\[0\]/);
assert.match(source, /Multiple active disposable runs exist for this user; refusing ambiguous permission ownership/);

console.log("Disposable permission ownership marker resolution passed");
