import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202612010023_attendance_historical_access_compat.sql", "utf8");
const dailyPage = fs.readFileSync("app/hr/attendance/daily/page.tsx", "utf8");

assert.match(migration, /begin;[\s\S]+commit;\s*$/, "Compatibility migration must be transactional");
assert.match(migration, /create table if not exists public\.attendance_historical_access/, "Migration must create the table");
assert.match(migration, /attendance_type text not null check \(attendance_type in \('labour', 'employee'\)\)/, "Table must support both final attendance types");
assert.match(migration, /company_id uuid references public\.companies\(id\)/, "Company scope must remain nullable in the final site-scoped definition");
assert.match(migration, /create or replace function public\.open_attendance_historical_access\([\s\S]+p_opened_by_email text/, "Migration must define the final 11-argument RPC");
assert.match(migration, /set search_path = public/, "SECURITY DEFINER RPC must pin search_path");
assert.match(migration, /Site does not belong to the requested organization/, "RPC must enforce site organization ownership");
assert.match(migration, /s\.organization_id = p_organization_id/, "RPC must compare site and requested organization IDs");
assert.match(migration, /revoke all on table public\.attendance_historical_access from public, anon, authenticated/, "Browser table access must be revoked");
assert.match(migration, /grant all on table public\.attendance_historical_access to service_role/, "Only service_role may access the table");
assert.match(migration, /revoke all on function public\.open_attendance_historical_access\([\s\S]+from public, anon, authenticated/, "Browser RPC execution must be revoked");
assert.match(migration, /grant execute on function public\.open_attendance_historical_access\([\s\S]+to service_role/, "Only service_role may execute the RPC");
assert.doesNotMatch(migration, /insert into public\.(erp_modules|permissions|roles|user_roles|user_access_assignments)/, "Migration must not seed catalog, permission, or assignment rows");
assert.doesNotMatch(migration, /grant all on table public\.attendance_historical_access to (public|anon|authenticated)/, "Migration must not grant browser table access");
assert.match(dailyPage, /const periodId = periodIds\[index\]/, "Daily submit must bind one period ID per request");
assert.match(dailyPage, /\/api\/hr\/attendance\/periods\/\$\{periodId\}\/submit/, "Daily submit must use the existing period submit endpoint");

console.log("Attendance historical-access compatibility and daily-submit contract tests passed.");
