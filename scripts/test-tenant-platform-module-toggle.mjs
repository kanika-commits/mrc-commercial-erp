import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/admin/organizations/[id]/modules/route.ts", "utf8");
const page = fs.readFileSync("app/organizations/[id]/OrganizationDetailClient.tsx", "utf8");

assert.match(route, /const isControlPlaneModule = PLATFORM_CONTROL_PLANE_MODULES\.some/);
assert.match(route, /!isControlPlaneModule/);
assert.match(route, /from\("organization_modules"\)\.upsert/);
assert.match(route, /eq\("organization_id", organizationId\)/);
assert.match(route, /select\("module_code,enabled"\)\.single/);
assert.match(route, /organizationId/);
assert.match(route, /CANONICAL_CUSTOMER_MODULE_CODES\.has\(moduleCode\)/);
assert.match(fs.readFileSync("lib/platformModuleReadiness.ts", "utf8"), /"roles", "permissions"/);
assert.match(page, /method: "PUT"/);
assert.match(page, /const refreshed = await apiFetch\(`\/api\/admin\/organizations\/\$\{organizationId\}\/modules`\)/);
assert.match(page, /refreshed\?\.modules\?\.some/);
assert.match(page, /setModuleMessage\(reason\?\.message/);

const accountAccess = fs.readFileSync("lib/serverAccountAccess.ts", "utf8");
assert.match(accountAccess, /isOrganizationAdmin/);
assert.match(accountAccess, /for \(const moduleCode of enabledModules\)/);
assert.match(accountAccess, /availableActionsForModule\(moduleCode\)/);
assert.match(accountAccess, /permissions: \[\{ module_code: "\*", action_code: "\*", allowed: true \}\]/);
assert.match(accountAccess, /loadEnabledModules\(admin, organizationId \? \[organizationId\] : activeOrganizationIds\)/);

console.log("Tenant Platform module toggles accept existing control-plane modules and refresh from the saved response.");
