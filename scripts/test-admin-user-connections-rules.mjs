import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/admin/users/[id]/route.ts", "utf8");
const page = fs.readFileSync("app/admin/users/[id]/page.tsx", "utf8");
const helper = fs.readFileSync("app/api/admin/users/_connections.ts", "utf8");

assert.match(route, /loadUserConnections\(supabase, id, actorOrganizationIds\)/, "Admin user GET/DELETE must load scoped connections");
assert.match(route, /status: 409/, "Blocked deletion must return a conflict response");
assert.match(route, /history is not deleted automatically/, "Blocked deletion must explain that history is preserved");
assert.match(helper, /site_hr_assignments/, "Connections must include Site HR assignments");
assert.match(helper, /labour_site_configurations/, "Connections must include Labour site configuration references");
assert.match(helper, /purchase_requisitions/, "Approval-step connections must resolve scope through the parent requisition");
assert.doesNotMatch(helper, /purchase_requisition_approval_steps.*organization_id/, "Approval steps must not query a nonexistent organization_id column");
assert.match(helper, /errors: string\[\]/, "Connection inventory must preserve per-source load errors");
assert.match(helper, /organization_name|company_name|site_name/, "Connections must resolve organization, company and site names");
assert.match(page, /Where this user is still connected/, "User details must show the connection section");
assert.match(page, /Blocks deletion/, "Blocking references must be visible in the details UI");
assert.match(page, /Some connection sources could not be loaded/, "Partial inventory errors must be visible without blanking the panel");
assert.match(page, /label="Status"/, "User status must remain visible in User Details");
console.log("Admin user connection rules passed.");
