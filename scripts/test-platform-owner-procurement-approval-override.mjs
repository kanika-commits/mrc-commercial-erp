import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(
  "supabase/migrations/202612040016_platform_owner_procurement_approval_override.sql",
  "utf8",
);

assert.match(migration, /role\.role_code in \('platform_owner', 'super_admin'\)/);
assert.match(
  migration,
  /current_step\.approver_user_id <> actor_id and not is_global_actor/,
);
assert.doesNotMatch(
  migration,
  /current_step\.approver_user_id <> actor_id then/,
  "the restored RPC must not retain an unconditional assignee-only guard",
);
assert.match(
  migration,
  /p_organization_id is null|Requisition is outside the requested organization/,
  "organization scoping must remain enforced",
);

console.log("Platform Owner procurement approval override checks passed.");
