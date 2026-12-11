import assert from 'node:assert/strict';
import fs from 'node:fs';

const documents = fs.readFileSync(
  'supabase/migrations/202612010014_labour_attendance_date_documents_foundation_compat.sql',
  'utf8'
);
const snapshots = fs.readFileSync(
  'supabase/migrations/202612010015_labour_attendance_submission_snapshots_foundation_compat.sql',
  'utf8'
);

for (const migration of [documents, snapshots]) {
  assert.match(migration, /begin;[\s\S]*commit;/i);
  assert.match(migration, /create extension if not exists pgcrypto/i);
  assert.match(migration, /revoke all on table[\s\S]*from public, anon, authenticated/i);
  assert.doesNotMatch(migration, /insert into (?:public\.)?(?:erp_modules|roles|role_permissions|user_permissions|organization_modules)/i);
  assert.doesNotMatch(migration, /grant .* to (?:public|anon|authenticated)/i);
}

assert.match(documents, /create table if not exists public\.labour_attendance_date_documents/i);
assert.match(documents, /storage_bucket text not null/i);
assert.match(documents, /storage_key text not null/i);
assert.match(documents, /labour_attendance_date_documents_active_uidx/i);
assert.match(documents, /labour_attendance_date_documents_scope_idx/i);
assert.match(documents, /mime_type = 'application\/pdf'/i);
assert.match(documents, /duplicate active Labour document period\/date rows exist/i);

assert.match(snapshots, /create table if not exists public\.labour_attendance_submission_versions/i);
assert.match(snapshots, /create table if not exists public\.labour_attendance_submission_version_rows/i);
assert.match(snapshots, /create or replace function public\.create_labour_attendance_submission_snapshot/i);
assert.match(snapshots, /security definer/i);
assert.match(snapshots, /set search_path = public/i);
assert.match(snapshots, /grant select, insert on table public\.labour_attendance_submission_versions to service_role/i);
assert.match(snapshots, /grant select, insert on table public\.labour_attendance_submission_version_rows to service_role/i);
assert.match(snapshots, /grant execute on function public\.create_labour_attendance_submission_snapshot\(uuid,date,jsonb\) to service_role/i);
assert.match(snapshots, /revoke all on function public\.create_labour_attendance_submission_snapshot\(uuid,date,jsonb\) from public, anon, authenticated/i);
assert.match(snapshots, /Missing Labour snapshot prerequisite/i);
assert.match(snapshots, /Incompatible Labour snapshot tables/i);

console.log('labour-foundation-table-compat: ok');
