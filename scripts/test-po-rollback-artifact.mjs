import fs from 'node:fs';
import assert from 'node:assert/strict';

const file = 'docs/production-migration-package/rollback-202612180001-company-assignment-compat-ba06.sql';
const sql = fs.readFileSync(file, 'utf8');
const functionEnd = sql.indexOf('$function$;');
const owner = sql.indexOf('ALTER FUNCTION', functionEnd);
const revoke = sql.indexOf('REVOKE ALL ON FUNCTION', owner);
const grantService = sql.indexOf('GRANT EXECUTE ON FUNCTION', revoke);
const commit = sql.lastIndexOf('commit;');

assert.equal((sql.match(/\$function\$/g) ?? []).length, 2, 'function dollar markers must be paired');
assert.notEqual(functionEnd, -1, 'CREATE FUNCTION must terminate with $function$;');
assert.ok(owner > functionEnd, 'ALTER FUNCTION must follow the function statement');
assert.ok(revoke > owner, 'REVOKE must follow ALTER FUNCTION');
assert.ok(grantService > revoke, 'GRANT must follow REVOKE');
assert.ok(commit > grantService, 'COMMIT must follow grants');
assert.equal(sql.slice(functionEnd, functionEnd + 11), '$function$;', 'missing function semicolon');

console.log('PASS: rollback artifact statement boundaries are executable');
