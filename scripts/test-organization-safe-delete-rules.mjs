import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/admin/organizations/[id]/route.ts", "utf8");
const migration = fs.readFileSync("supabase/migrations/202612190001_safe_organization_delete.sql", "utf8");
const button = fs.readFileSync("components/DeleteOrganizationButton.tsx", "utf8");

assert.match(route, /requirePermission\(request, "organizations", "delete"\)/);
assert.match(route, /admin\.rpc\("delete_unused_organization"/);
assert.match(route, /linked_counts/);
assert.doesNotMatch(route, /\.from\("organizations"\)\s*\.delete/);
assert.match(migration, /security definer/);
assert.match(migration, /c\.relname not in \('organizations', 'organization_modules'\)/);
assert.match(migration, /delete from public\.organization_modules/);
assert.match(migration, /delete from public\.organizations/);
assert.match(migration, /organization_modules/);
assert.match(migration, /organization_id = \$1/);
assert.match(migration, /3b65abde-9f9f-4f1b-bd40-fa261a76920b/);
assert.match(migration, /revoke all on function/);
assert.match(migration, /grant execute on function.*service_role/);
assert.match(button, /Blockers:/);
assert.match(button, /Deactivate the organization instead/);

console.log("Safe organization deletion regression passed.");
