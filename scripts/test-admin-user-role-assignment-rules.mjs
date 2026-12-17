import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(file, "utf8");
const addPage = read("app/admin/users/new/page.tsx");
const editPage = read("app/admin/users/[id]/page.tsx");
const optionsRoute = read("app/api/admin/access-options/route.ts");
const createRoute = read("app/api/admin/create-user/route.ts");
const editRoute = read("app/api/admin/users/[id]/route.ts");

for (const page of [addPage, editPage]) {
  assert.match(page, /Select organization first/);
  assert.match(page, /selectedOrganizationIds\.includes\(role\.organization_id\)/);
  assert.match(page, /setSelectedRoleIds\(\(rolePrev\)/);
  assert.match(page, /roleGroups/);
}
assert.match(optionsRoute, /not\("organization_id", "is", null\)/);
assert.match(optionsRoute, /role\.role_code !== "platform_owner"/);
assert.match(createRoute, /role\.role_code === "platform_owner"/);
assert.match(createRoute, /!role\.organization_id \|\| !requestedOrganizationIds\.includes\(role\.organization_id\)/);
assert.match(editRoute, /role\.role_code === "platform_owner"/);
assert.match(editRoute, /!role\.organization_id \|\| !\(organization_ids \|\| \[\]\)\.includes\(role\.organization_id\)/);

console.log("PASS: Add/Edit User role selection and organization ownership guards");
