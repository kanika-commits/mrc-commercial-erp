import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/labour/workers/[id]/deployments/route.ts", "utf8");
const page = fs.readFileSync("app/labour/workers/[id]/page.tsx", "utf8");
const migration = fs.readFileSync("supabase/migrations/202611270001_labour_platform_owner_manage_work_atomic.sql", "utf8");

assert.match(route, /requireLabourPermission\(request, "labour_workers", "change_deployment"\)/);
assert.match(route, /Labour Manage permission is required to reactivate/);
assert.match(route, /permission\.module_code === "labour_workers" && permission\.action_code === "change_deployment"/);
assert.doesNotMatch(route, /Only a Platform Owner can reactivate/);
assert.match(route, /isPlatformOwner = access\.auth\.roleCodes\.includes\("platform_owner"\)/);
assert.match(route, /effectiveFrom < daysBefore\(today, 5\)/);
assert.match(route, /rpc\("manage_labour_work_atomic"/);
assert.match(route, /const useAtomicManage = isReactivation \|\| \(isPlatformOwner && includeRateChange\)/, "authorized non-Platform Owners use the atomic reactivation path");
assert.match(route, /validateIndependentCompanySite\(access, worker\.organization_id, companyId, siteId\)/);
assert.match(route, /dateRange\(effectiveFrom, todayInIst\(\)\)/);
assert.match(page, /setManageStatus\(worker\.status === "inactive" && canChangeDeployment \? "active" : worker\.status\)/);
assert.match(page, /min=\{worker\.status === "inactive" \? daysBefore\(todayInIst\(\), 5\) : undefined\}/);
assert.match(page, /Backdated reactivation: the new assignment will start on/);
assert.match(migration, /Reactivation effective date must be today or within the previous five calendar days/);
assert.match(migration, /finalized payroll exists for the affected month/);
assert.match(migration, /revoke all on function public\.manage_labour_work_atomic/);

console.log("Labour scoped reactivation rules passed.");
