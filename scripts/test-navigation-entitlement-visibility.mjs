import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(path, "utf8");
const shell = read("components/AppShell.tsx");
const landing = read("components/ModulePage.tsx");
const registry = read("lib/moduleNavigation.ts");
const guard = read("components/AuthGuard.tsx");

// Navigation and landing cards must use the same two gates: the organization
// entitlement and the user's view permission. A Platform Owner's control-plane
// role must not turn on business modules for a selected organization.
for (const source of [shell, landing, registry]) {
  assert.match(source, /hasEnabledModule/, "module visibility must check entitlements");
  assert.match(source, /can\([^\n]+, [^\n]+, "view"\)/, "module visibility must check view permission");
}
assert.match(shell, /hasGlobalAccess\(access\) && !tenantScoped/);
assert.match(landing, /hasGlobalAccess\(access\) && access\?\.tenantContext\?\.scope !== "organization"/);
assert.match(registry, /hasEnabledModule\(access, module\.module_code\) && can/);

// Reports is a normal entitled module, including for direct route access.
assert.match(guard, /canViewModule\(access, "reports"\)/);
assert.match(guard, /hasEnabledModule\(access, moduleCode\)/);

console.log("Navigation entitlement visibility rules passed.");
