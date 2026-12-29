import assert from "node:assert/strict";
import fs from "node:fs";
const source = fs.readFileSync("lib/moduleEntitlements.ts", "utf8");
assert.match(source, /labour_documents:\s*\["labour_workers",\s*"labour"\]/);
assert.match(source, /export function hasModuleEntitlement/);
console.log("PASS: labour_documents inherits labour_workers/labour entitlement only");
