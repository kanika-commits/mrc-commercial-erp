import assert from 'node:assert/strict';
import fs from 'node:fs';

const migration = fs.readFileSync(
  'supabase/migrations/202612010017_credit_note_foundation_compat.sql',
  'utf8'
);

assert.match(migration, /begin;[\s\S]*commit;/i);
assert.match(migration, /create table if not exists public\.credit_notes/i);
assert.match(migration, /credit_notes_work_order_organization_fk/i);
assert.match(migration, /credit_notes_vendor_organization_fk/i);
assert.match(migration, /credit_notes_ra_bill_organization_fk/i);
assert.match(migration, /credit_note_documents_note_organization_fk/i);
assert.match(migration, /credit_note_rejections_note_organization_fk/i);
assert.match(migration, /enable row level security/i);
assert.match(migration, /revoke all on table public\.credit_notes[\s\S]*from public, anon, authenticated/i);
assert.match(migration, /grant all on table public\.credit_notes[\s\S]*to service_role/i);
assert.match(migration, /credit-note-documents', 'credit-note-documents', false/i);
assert.doesNotMatch(migration, /insert into (?:public\.)?(?:erp_modules|roles|role_permissions|user_permissions|organization_modules)/i);
assert.doesNotMatch(migration, /grant .* to (?:public|anon|authenticated)/i);
assert.doesNotMatch(migration, /delete from|update public\./i);

console.log('credit-note-foundation-compat: ok');
