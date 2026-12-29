import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/admin/users/[id]/route.ts", "utf8");
const page = fs.readFileSync("app/admin/users/[id]/page.tsx", "utf8");
const access = fs.readFileSync("lib/serverAccountAccess.ts", "utf8");

assert.match(route, /organization_user_permissions/);
assert.match(route, /selectedOrganizationId/);
assert.match(route, /Direct permissions must belong to the selected organization/);
assert.match(route, /\.eq\("organization_id", selectedOrganizationId\)/);
assert.match(page, /Select exactly one organization before editing direct permissions/);
assert.match(page, /organization_user_permissions: permissionRows/);
assert.match(page, /loadSequenceRef/);
assert.match(access, /organization_user_permissions/);
assert.doesNotMatch(page, /(?<!organization_)user_permissions:\s*permissionRows/);

console.log("Organization-scoped direct permission contract: PASS");
