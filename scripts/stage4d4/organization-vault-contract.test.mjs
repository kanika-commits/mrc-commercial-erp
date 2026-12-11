import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/202611270009_organization_google_vault_rpc.sql"), "utf8");
const adapter = fs.readFileSync(path.join(root, "lib/serverCredentialVault.ts"), "utf8");

test("Vault integration is gated, server-only, organization-bound, and fail-closed", () => {
  assert.match(migration, /to_regnamespace\('vault'\)/);
  assert.match(migration, /security definer set search_path = public, vault, pg_temp/g);
  assert.match(migration, /vault\.decrypted_secrets/);
  assert.match(migration, /vault\.create_secret/);
  assert.match(migration, /siteqube\/google\/.*gen_random_uuid\(\)/);
  assert.match(migration, /v_secret_name/);
  assert.match(migration, /vault\.update_secret/);
  assert.match(migration, /delete from vault\.secrets/);
  assert.match(migration, /revoke all on function public\.(store|load|update|revoke)_organization_google_oauth_credential/);
  assert.match(migration, /grant execute on function public\.(store|load|update|revoke)_organization_google_oauth_credential[\s\S]*to service_role/);
  assert.match(migration, /outside the authorized organization/);
  assert.match(adapter, /SUPABASE_VAULT_RPC_ENABLED !== "true"/);
  assert.match(adapter, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(adapter, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
});
