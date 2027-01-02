import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/admin/users/[id]/route.ts", "utf8");
const accountAccess = fs.readFileSync("lib/serverAccountAccess.ts", "utf8");
assert.match(route, /\.from\("user_roles"\)\.select\("role_id"\)\.eq\("user_id", id\)/);
assert.match(accountAccess, /\.from\("user_roles"\)\.select\("role_id"\)\.eq\("user_id", user\.id\)/);
assert.match(route, /\.from\("user_roles"\)[\s\S]+\.select\("role_id"\)/);
assert.match(route, /user_access_assignments/);
console.log("Legacy User Access compatibility rules: PASS");
