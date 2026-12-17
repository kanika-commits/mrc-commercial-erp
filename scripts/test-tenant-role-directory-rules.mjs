import assert from "node:assert/strict";
import fs from "node:fs";

const files = Object.fromEntries([
  ["roles", "app/api/admin/roles/route.ts"],
  ["role", "app/api/admin/roles/[id]/route.ts"],
  ["permissions", "app/api/admin/permissions/route.ts"],
  ["users", "app/api/admin/users/route.ts"],
  ["createUser", "app/api/admin/create-user/route.ts"],
  ["user", "app/api/admin/users/[id]/route.ts"],
].map(([key, file]) => [key, fs.readFileSync(file, "utf8")]));

assert.match(files.roles, /query\.eq\("organization_id", selectedOrganizationId\)/);
assert.match(files.roles, /if \(!organizationId\)/);
assert.match(files.permissions, /roleQuery\.eq\("organization_id", selectedOrganizationId\)/);
assert.match(files.permissions, /role\.role_code === "platform_owner"/);
assert.match(files.createUser, /!role\.organization_id \|\| !requestedOrganizationIds\.includes\(role\.organization_id\)/);
assert.match(files.user, /role\.role_code === "platform_owner" \|\| !role\.organization_id/);
assert.match(files.role, /!role\.organization_id \|\| !tenantId \|\| role\.organization_id !== tenantId/);
assert.match(files.users, /role\.role_code !== "platform_owner" && role\.organization_id !== null/);

console.log("PASS: tenant role directory scoping, global-role exclusion, and assignment guards");
