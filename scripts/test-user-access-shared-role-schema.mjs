import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/admin/users/[id]/route.ts", "utf8");
const page = fs.readFileSync("app/admin/users/[id]/page.tsx", "utf8");
const access = fs.readFileSync("lib/serverAccountAccess.ts", "utf8");
assert.match(route, /from\("roles"\)[\s\S]+select\("id, role_name, role_code, status"\)/);
assert.doesNotMatch(route, /select\("id, role_name, role_code, status, organization_id"\)/);
assert.match(route, /user_access_assignments/);
assert.match(route, /user_roles"\)\.insert/);
assert.match(route, /legacyUserRoles = true/);
assert.match(route, /if \(legacyUserRoles\) \{/);
assert.match(page, /const visibleRoles = useMemo\(\(\) => roles/);
assert.match(access, /from\("roles"\)\.select\("id, role_code, status"\)/);
assert.doesNotMatch(access, /\.from\("roles"\)\.select\("id, role_code, status, organization_id"\)/);
assert.match(access, /legacyRoleSchema = true/);
assert.match(route, /You cannot assign a role owned by another organization\.|organization_ids/);
console.log("User Access shared-role schema and scoped assignment rules: PASS");
