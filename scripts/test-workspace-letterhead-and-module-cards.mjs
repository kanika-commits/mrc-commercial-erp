import assert from "node:assert/strict";
import fs from "node:fs";

const lookup = fs.readFileSync("app/api/work-orders/create-lookups/route.ts", "utf8");
const form = fs.readFileSync("app/work-orders/new/structured/page.tsx", "utf8");
const cards = fs.readFileSync("components/ModulePage.tsx", "utf8");

assert.match(lookup, /from\("procurement_company_letterheads"\)/);
assert.match(lookup, /eq\("organization_id", tenant\.organizationId\)/);
assert.doesNotMatch(lookup, /procurement_company_letterheads[^\n]*eq\("is_default", true\)/);
assert.match(lookup, /order\("is_default", \{ ascending: false \}\)/);
assert.match(lookup, /version\.version_status === "ready"/);
assert.match(form, /No eligible active letterhead with a ready version exists/);
assert.match(form, /!lookupError && lookups\.letterheads/);
assert.match(cards, /module_code: "wo_approval"/);
assert.match(cards, /route: "\/approvals\/work-orders"/);
assert.match(cards, /hasEnabledModule\(access, "wo_approval"\)/);
assert.match(cards, /can\(permissions, "wo_approval", "view"\)/);

console.log("Workspace letterhead empty-state and Purchase card access checks passed.");
