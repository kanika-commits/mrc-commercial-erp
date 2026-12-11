import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const read = (file) => fs.readFileSync(`${root}/${file}`, "utf8");

const accountAccess = read("lib/serverAccountAccess.ts");
const permissions = read("lib/serverPermissions.ts");
const bootstrap = read("app/api/admin/bootstrap/route.ts");
const currentAccess = read("app/api/admin/current-access/route.ts");
const procurementAccess = read("lib/serverProcurementAccess.ts");
const requisitions = read("app/api/procurement/requisitions/route.ts");
const queue = read("app/api/procurement/purchase-queue/route.ts");
const materialIssue = read("app/api/procurement/material-issues/[id]/route.ts");
const requirePermissionComponent = read("components/RequirePermission.tsx");

assert.match(accountAccess, /availableActionsForModule/);
assert.match(accountAccess, /organizationId && activeGlobalPlatformOwner/);
assert.match(accountAccess, /for \(const moduleCode of enabledModules\)/);
assert.match(accountAccess, /permissionMap\.set\(`\$\{moduleCode\}:\$\{actionCode\}`/);

for (const source of [permissions]) {
  assert.match(source, /selectedPlatformOwner/);
  assert.match(source, /context\.tenantContext\?\.scope === "organization"/);
  assert.match(source, /enforceOrganizationModule\(request, context, moduleCode\)/);
}

assert.match(bootstrap, /resolveTenantContextForRequest\(adminClient, request, user\)/);
assert.match(bootstrap, /loadActiveAccountContext\(adminClient, user, \{ organizationId: tenantContext\.organizationId \}\)/);
assert.match(currentAccess, /if \(!initialAccountContext\.isGlobalAccess\)/);

assert.match(procurementAccess, /if \(context\?\.tenantContext\?\.organizationId\) return false/);
for (const source of [requisitions, queue, materialIssue]) {
  assert.match(source, /requirePurchaseOrder/);
  assert.match(source, /applyOrganizationAccess/);
}
assert.match(materialIssue, /\.eq\("organization_id", issue\.organization_id\)/);
assert.match(requirePermissionComponent, /access\?\.roleCodes\?\.includes\("platform_owner"\)/);
assert.match(requirePermissionComponent, /isPlatformOwnerControlPlaneModule\(moduleCode\)/);

console.log("Selected-organization Platform Owner Procurement access contract: PASS");
