import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync("components/AuthGuard.tsx", "utf8");

assert.match(source, /hasEnabledModule\(access, matchedModule\.module_code\)/);
assert.match(source, /hasEnabledModule\(access, matchedModule\.module_code\)[\s\S]*access\.roleCodes\.includes\("super_admin"\)/);
assert.match(source, /access\.roleCodes\.includes\("super_admin"\)\s*\|\|\s*can\(access\.permissions/);
console.log("Tenant Super Admin route-guard parity passed");
