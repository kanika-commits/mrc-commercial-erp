import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(
  new URL("../../supabase/migrations/202612040009_disposable_hr_tracker_qualify_vars.sql", import.meta.url),
  "utf8",
);

assert.match(migration, /v_run_id text/);
assert.match(migration, /v_organization_id uuid/);
assert.match(migration, /v_record_id uuid/);
assert.match(migration, /values\s*\(\s*v_run_id,\s*v_organization_id,\s*tg_table_name,\s*v_record_id/);
assert.doesNotMatch(migration, /values\s*\(\s*run_id,\s*organization_id,\s*tg_table_name,\s*record_id/);
console.log("Disposable HR tracker variable qualification contract passed.");
