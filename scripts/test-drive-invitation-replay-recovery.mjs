import assert from "node:assert/strict";
import fs from "node:fs";

const callback = fs.readFileSync("app/api/admin/organization-storage/oauth/callback/route.ts", "utf8");
const correction = fs.readFileSync("supabase/migrations/202611280003_drive_invitation_processing_recovery.sql", "utf8");
const vault = fs.readFileSync("supabase/migrations/202611280002_organization_drive_invitation_vault_rpc.sql", "utf8");

assert.match(callback, /params\.get\("error"\)/);
assert.match(callback, /getAuthorizedIdentity/);
assert.match(callback, /invitation\.invited_email/);
assert.match(callback, /recover_organization_drive_connection_invitation/);
assert.doesNotMatch(callback, /accept_organization_drive_connection_invitation/);
assert.match(correction, /status = 'processing'/);
assert.match(correction, /i\.status = 'pending'/);
assert.match(correction, /status IN \('pending', 'processing', 'accepted', 'expired', 'revoked'\)/);
assert.match(vault, /status = 'processing'/);
assert.match(vault, /status = 'accepted'/);
assert.match(vault, /revoke all on function/);
assert.match(vault, /organization_drive_invitation_secret_attempts/);
assert.match(vault, /cleaned_at/);
assert.match(vault, /secret_ref = p_secret_ref/);
assert.match(vault, /delete from vault\.secrets where id = v_secret/);
assert.match(vault, /for update/);
assert.match(vault, /is distinct from p_secret_ref/);
assert.match(vault, /already has a Vault credential/);
assert.match(vault, /organization_storage_configurations.*for update/s);
assert.doesNotMatch(vault, /vault\.update_secret\(v_secret/);
console.log("Drive invitation replay, identity, and recovery rules passed.");
