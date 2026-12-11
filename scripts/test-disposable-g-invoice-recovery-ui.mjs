import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync("app/organizations/[id]/OrganizationDetailClient.tsx", "utf8");
const route = fs.readFileSync("app/api/admin/disposable-g-invoice-recovery/route.ts", "utf8");
assert.match(page, /Invoice recovery dry run/);
assert.match(page, /apiFetch\("\/api\/admin\/disposable-g-invoice-recovery"/);
assert.match(page, /JSON\.stringify\(\{ dry_run: true \}\)/);
assert.match(route, /requirePlatformOwner/);
assert.match(route, /body\.dry_run === true/);
assert.match(route, /body\.execute !== true/);
assert.match(route, /Exact recovery confirmation is required/);
console.log("G invoice recovery UI request and authorization contract: PASS");
