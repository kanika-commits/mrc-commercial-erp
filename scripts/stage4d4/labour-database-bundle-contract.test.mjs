import assert from 'node:assert/strict';
import fs from 'node:fs';

const vendor = fs.readFileSync(
  'supabase/migrations/202612010016_vendor_audit_acl_compat.sql',
  'utf8'
);

assert.match(vendor, /enable row level security/i);
assert.match(vendor, /revoke all on table public\.vendor_audit_logs from public, anon, authenticated/i);
assert.match(vendor, /grant all on table public\.vendor_audit_logs to service_role/i);
assert.match(vendor, /organization_id is null/i);
assert.match(vendor, /browser-role policy exists/i);
assert.doesNotMatch(vendor, /insert into|update |delete from|truncate /i);
assert.doesNotMatch(vendor, /erp_modules|role_permissions|user_permissions|organization_modules/i);

const source = fs.readFileSync(
  'supabase/migrations/202612010018_labour_rpc_organization_wrappers_compat.sql',
  'utf8'
);
assert.match(source, /p_organization_id uuid/);
assert.match(source, /grant execute on function public\.replace_labour_wage_lines\(uuid, uuid, jsonb, jsonb, uuid, text, text\)\s+to service_role/i);
assert.match(source, /grant execute on function public\.bulk_update_labour_daily_rates_atomic\(uuid, uuid\[\], numeric, date, text, uuid, text, text\)\s+to service_role/i);
assert.match(source, /grant execute on function public\.finalize_labour_attendance_dates_atomic\(uuid, uuid\[\], date, jsonb\)\s+to service_role/i);
assert.match(source, /grant execute on function public\.finalize_labour_attendance_period_atomic\(uuid, uuid, jsonb\)\s+to service_role/i);

console.log('labour-database-bundle-contract: ok');
