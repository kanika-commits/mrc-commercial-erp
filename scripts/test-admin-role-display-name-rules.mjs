import fs from "node:fs";

const files = {
  api: "app/api/admin/roles/[id]/route.ts",
  rolesPage: "app/admin/roles/page.tsx",
  permissionsPage: "app/admin/permissions/page.tsx",
  usersPage: "app/admin/users/page.tsx",
  userDetail: "app/admin/users/[id]/page.tsx",
  newUser: "app/admin/users/new/page.tsx",
};

const source = Object.fromEntries(
  Object.entries(files).map(([key, file]) => [key, fs.readFileSync(file, "utf8")]),
);

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(source.api.includes('requirePermission(request, "roles", "edit")'), "PATCH must enforce roles edit permission");
assert(source.api.includes('update({ role_name: roleName })'), "PATCH must update only role_name");
assert(!source.api.includes("role_code: roleCode") && !source.api.includes("role_permissions"), "PATCH must not change canonical role code or permissions");
assert(source.rolesPage.includes('fetch(`/api/admin/roles/${roleId}`') && source.rolesPage.includes('method: "PATCH"'), "Roles page must provide display-name editing");
assert(source.permissionsPage.includes('fetch(`/api/admin/roles/${selectedRoleId}`') && source.permissionsPage.includes('role_name: nextName'), "Permission page must provide display-name editing");
for (const [name, text] of Object.entries(source)) {
  if (["api", "rolesPage", "permissionsPage"].includes(name)) continue;
  assert(text.includes("role_name"), `${files[name]} must continue to use role_name for labels`);
}
assert(source.permissionsPage.includes('select("id, role_name, role_code, is_system_role")'), "Permission role selector must retain canonical role_code");
assert(source.rolesPage.includes("role.role_code"), "Role administration must still display canonical role code");
assert(source.rolesPage.includes("AlertMessage") && source.rolesPage.includes('type={messageType}'), "Role feedback must use dismissible typed alerts");

console.log("Admin role display-name rules passed.");
