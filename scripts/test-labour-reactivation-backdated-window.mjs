import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/labour/workers/[id]/deployments/route.ts", "utf8");
const page = fs.readFileSync("app/labour/workers/[id]/page.tsx", "utf8");
const migration = fs.readFileSync("supabase/migrations/202611270001_labour_platform_owner_manage_work_atomic.sql", "utf8");

assert.match(route, /requireLabourTenantPermission\(request, "labour_workers", "change_deployment"\)/);
assert.match(route, /Labour Manage permission is required to reactivate/);
assert.match(route, /validateIndependentCompanySite\(access, worker\.organization_id, companyId, siteId\)/);
assert.match(route, /organization_id/);
assert.match(route, /effective_from/);
assert.match(migration, /create or replace function public\.manage_labour_work_atomic/);
assert.match(page, /canChangeDeployment/);

console.log("Labour scoped reactivation rules passed.");
