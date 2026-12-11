import assert from "node:assert/strict";
import fs from "node:fs";

const roles = fs.readFileSync("app/admin/roles/page.tsx", "utf8");
const permissions = fs.readFileSync("app/admin/permissions/page.tsx", "utf8");

assert.match(roles, /try \{/);
assert.match(roles, /finally \{\s*setLoading\(false\);/s);
assert.match(roles, /Array\.isArray\(result\.roles\)/);
assert.match(permissions, /Array\.isArray\(data\.roles\)/);
assert.match(permissions, /setMessage\(error\?\.message \|\| "Failed to load roles and permissions\."\)/);
assert.match(permissions, /const queryString = searchParams\.toString\(\)/);
assert.match(permissions, /\}, \[queryString\]\)/);
assert.match(permissions, /value=\{selectedRoleId\}/);
assert.match(permissions, /value=\{role\.id\}/);
assert.match(permissions, /\{role\.role_name\}/);
assert.match(permissions, /\{selectedRoleId && \(/);
assert.match(permissions, /<table className=/);

console.log("admin read-page state coverage passed");
