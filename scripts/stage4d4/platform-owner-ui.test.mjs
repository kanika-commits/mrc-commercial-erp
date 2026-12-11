import assert from "node:assert/strict";
import fs from "node:fs";

const read = (file) => fs.readFileSync(file, "utf8");
const shell = read("app/platform/PlatformShell.tsx");
const overview = read("app/api/platform/overview/route.ts");
const detail = read("app/api/platform/organizations/[id]/route.ts");
for (const source of [overview, detail]) assert.match(source, /requirePlatformOwner/);
assert.match(shell, /\/platform\/organizations/);
assert.match(overview, /organization_modules/);
assert.match(detail, /organization_domains/);
assert.match(detail, /organization_memberships/);
assert.match(read("app/platform/page.tsx"), /\/api\/platform\/overview/);
assert.match(read("app/platform/organizations/page.tsx"), /\/api\/platform\/overview/);
assert.match(read("app/platform/organizations/[id]/page.tsx"), /\/api\/platform\/organizations/);
console.log("Tenant Platform Owner UI contract: PASS");
