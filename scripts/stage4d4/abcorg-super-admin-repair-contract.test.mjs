import assert from "node:assert/strict";
import fs from "node:fs";

const sql = fs.readFileSync("supabase/test-bootstrap/abcorg-super-admin-access-repair.sql", "utf8");

assert.match(sql, /begin;[\s\S]*commit;/i);
assert.match(sql, /414120f9-275e-451f-bcef-7312f984c805/);
assert.match(sql, /053a19e9-f345-47c0-9d96-1808a98f994f/);
assert.match(sql, /abcorg\.localhost/);
assert.match(sql, /module_code in \('companies', 'sites', 'users'\)/);
assert.match(sql, /foreach v_module_code in array array\['companies', 'sites', 'users'\]/);
assert.match(sql, /no source-verified permission will be granted/);
assert.match(sql, /organization_id, role_id, module_code/);
assert.match(sql, /organization_id, role_id, module_code, action_code, allowed/);
assert.doesNotMatch(sql, /delete from|update public\.(organizations|organization_domains|organization_modules|companies|sites|organization_branding)/i);
assert.doesNotMatch(sql, /delete\s+from\s+public\.(roles|user_roles|role_permissions)/i);
assert.doesNotMatch(sql, /update\s+public\.(roles|user_roles|role_permissions)/i);
assert.match(sql, /where organization_id = v_org/);

console.log("ABCOrg Super Admin repair contract passed.");
