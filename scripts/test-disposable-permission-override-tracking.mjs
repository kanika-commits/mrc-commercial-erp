import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202612030003_disposable_permission_override_tracking.sql", "utf8");
const helper = fs.readFileSync("lib/disposableHrLabourUserTracking.server.ts", "utf8");
const route = fs.readFileSync("app/api/admin/users/[id]/route.ts", "utf8");

for (const text of [migration, helper, route]) {
  if (!text.includes("permission_override")) throw new Error("permission_override tracking is incomplete");
}
if (!migration.includes("to_regclass('public.user_permissions')")) throw new Error("missing user_permissions prerequisite guard");
if (!helper.includes('"user_permissions"')) throw new Error("cleanup does not cover user_permissions");
if (!route.includes("disposable_hr_labour_test_runs")) throw new Error("editor does not resolve the exact active run");
if (!route.includes("preserve every existing")) throw new Error("disposable resave does not preserve existing control-plane rows");
if (!route.includes("existingByKey")) throw new Error("permission resave is not idempotent by permission key");
if (!route.includes("Multiple active disposable runs exist")) throw new Error("ambiguous run ownership is not fail-closed");
if (!route.includes("deleteScopedUserPermissions(supabase, id, visibleModuleCodes, visiblePermissionKeys)")) throw new Error("ordinary editor path is missing");
console.log("permission override tracking static checks passed");
