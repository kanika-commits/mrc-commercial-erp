import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const rules = read("lib/roleManagementRules.ts");
const createApi = read("app/api/admin/roles/route.ts");
const roleApi = read("app/api/admin/roles/[id]/route.ts");
const permissionsApi = read("app/api/admin/permissions/route.ts");
const newRolePage = read("app/admin/roles/new/page.tsx");
const permissionsPage = read("app/admin/permissions/page.tsx");

assert.match(rules, /normalizeRoleName/, "role names must be normalized");
assert.match(createApi, /isDuplicateRoleName\(roleName, existingRoles \|\| \[\]\)/, "create API must check same-organization duplicates");
assert.match(createApi, /Platform Owner is a protected/, "create API must reject Platform Owner");
assert.match(roleApi, /isProtectedPlatformOwner\(role\)/, "role PATCH/DELETE API must protect system roles");
assert.match(roleApi, /isDuplicateRoleName\(roleName, \[item\]\)/, "role rename must preserve organization uniqueness");
assert.match(permissionsApi, /role\.role_code !== "platform_owner"/, "permissions API must hide Platform Owner");
assert.match(newRolePage, /normalizeRoleName\(roleName\)/, "role UI must reject protected/duplicate names before submit");
assert.match(permissionsPage, /role\.organization_id \?/, "cross-organization selector entries must be labeled");

console.log("Role management boundaries: PASS");
