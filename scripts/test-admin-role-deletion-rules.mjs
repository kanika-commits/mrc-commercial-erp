import fs from "node:fs";

const api = fs.readFileSync("app/api/admin/roles/[id]/route.ts", "utf8");
const page = fs.readFileSync("app/admin/roles/page.tsx", "utf8");

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

assert(api.includes('export async function DELETE'), "Role API must expose DELETE");
assert(api.includes('requirePermission(request, "roles", "edit")'), "Role deletion must use the existing role-admin permission");
assert(api.includes('.from("user_roles")') && api.includes('.eq("role_id", roleId)'), "Deletion must inspect user_roles assignments");
assert(api.includes('.from("profiles")') && api.includes("full_name, email"), "Assigned-user details must include names and emails");
assert(api.includes("role.is_system_role") && api.includes('"platform_owner", "super_admin"'), "System roles must be protected");
assert(api.includes(".eq(\"is_system_role\", false)"), "Final deletion must exclude system roles");
assert(api.includes("23503") && api.includes('user_roles'), "Foreign-key races must be handled as blocked deletions");
assert(api.includes("assigned_users"), "Blocked deletions must return assigned users");
assert(page.includes("Delete role") && page.includes("confirmDeleteRole"), "Roles UI must provide confirmation deletion");
assert(page.includes("Protected") && page.includes("is_system_role"), "Roles UI must identify protected roles");
assert(page.includes("Assigned users:") && page.includes('setMessageType("error")'), "Blocked deletion must show dismissible error feedback");

console.log("Admin role deletion rules passed.");
