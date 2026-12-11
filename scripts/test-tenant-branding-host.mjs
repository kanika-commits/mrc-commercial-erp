import assert from "node:assert/strict";
import fs from "node:fs";

const brandingRoute = fs.readFileSync("app/api/branding/route.ts", "utf8");
const login = fs.readFileSync("app/login/page.tsx", "utf8");

assert.match(brandingRoute, /trustedRequestHost\(request\)/);
assert.match(brandingRoute, /resolveTenantHost\(/);
assert.match(brandingRoute, /status: 404/);
assert.doesNotMatch(brandingRoute, /defaultTenantBranding/);
assert.doesNotMatch(brandingRoute, /mrc\.siteqube\.com/);
assert.doesNotMatch(brandingRoute, /resolveCurrentOrganization/);
assert.match(login, /Workspace unavailable/);
assert.doesNotMatch(login, /fallbackBrandingForHost/);
assert.doesNotMatch(login, /defaultTenantBranding/);

const branding = fs.readFileSync("components/AppShell.tsx", "utf8");
assert.match(branding, /setBrandingStatus\("unavailable"\)/);
assert.match(branding, /Workspace unavailable/);
assert.doesNotMatch(branding, /setBranding\(defaultTenantBranding\);\s*setBrandingStatus\("fallback"\)/);

const tenantBranding = fs.readFileSync("lib/tenantBranding.ts", "utf8");
assert.doesNotMatch(tenantBranding, /organizationName:\s*"MRC Group"/);

console.log("Tenant branding host fallback tests passed.");
