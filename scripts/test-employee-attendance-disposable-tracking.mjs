import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202612030005_disposable_employee_attendance_tracking.sql", "utf8");
const preflight = fs.readFileSync("supabase/test-bootstrap/disposable-employee-attendance-tracking-preflight.sql", "utf8");
const route = fs.readFileSync("app/api/admin/disposable-hr-labour-tests/repair-employee-attendance-manifest/route.ts", "utf8");
const daily = fs.readFileSync("app/api/hr/attendance/daily/route.ts", "utf8");
const shared = fs.readFileSync("app/api/hr/attendance/_shared.ts", "utf8");
const cleanup = fs.readFileSync("lib/disposableHrLabourCleanup.server.ts", "utf8");
const organizationDetail = fs.readFileSync("app/organizations/[id]/OrganizationDetailClient.tsx", "utf8");

for (const table of ["employee_attendance_periods", "employee_attendance_daily_submissions", "employee_attendance"]) {
  assert.match(migration, new RegExp(`'${table}'`));
  assert.match(migration, new RegExp(`trg_track_disposable_employee_attendance`));
  assert.match(cleanup, new RegExp(`"${table}"`));
}
assert.match(migration, /disposable_test_run_id/);
assert.match(migration, /disposable_test_auth_user_id/);
assert.match(migration, /v_table_name/);
assert.match(migration, /v_column_name/);
assert.doesNotMatch(migration, /^\s*table_name\s+text;$/m);
assert.doesNotMatch(migration, /^\s*column_name\s+text;$/m);
assert.doesNotMatch(migration, /c\.table_name\s*=\s*table_name/);
assert.doesNotMatch(migration, /c\.column_name\s*=\s*column_name/);
assert.doesNotMatch(migration, /rel\.relname\s*=\s*table_name/);
assert.match(migration, /on conflict \(run_id, organization_id, table_name, record_id\) do nothing/i);
assert.match(migration, /employee_attendance_daily_submissions.*period_id/s);
assert.match(migration, /employee_attendance.*period_id/s);
assert.match(migration, /employee_attendance.*employee_id/s);
assert.match(migration, /grant execute on function public\.repair_disposable_employee_attendance_manifest.*to service_role/i);
assert.doesNotMatch(migration, /grant execute on function public\.repair_disposable_employee_attendance_manifest[^;]* to (public|anon|authenticated)/i);
assert.match(route, /requirePlatformOwner/);
assert.match(route, /repair_disposable_employee_attendance_manifest/);
assert.match(route, /body\.dry_run !== false/);
assert.doesNotMatch(route, /body\.run_id/);
assert.match(migration, /where organization_id = p_organization_id and run_id = org\.disposable_test_run_id and status = 'active'/);
assert.match(migration, /created_by is distinct from run\.auth_user_id/);
assert.match(migration, /submission\.period_id is distinct from p_period_id/);
assert.match(migration, /attendance\.period_id is distinct from p_period_id/);
assert.match(daily, /employee_attendance_daily_submissions/);
assert.match(shared, /employee_attendance_periods/);
assert.match(cleanup, /employee_attendance_daily_submissions.*employee_attendance.*employee_attendance_periods/s);
assert.match(preflight, /READ-ONLY clone preflight/);
assert.match(preflight, /manifest_unique_key/);
assert.match(preflight, /existing_trigger_replacement_safe/);
assert.match(preflight, /kcuksdrqyfpklgiepwsd/);
assert.doesNotMatch(preflight, /c\.table_name\s*=\s*table_name/);
assert.doesNotMatch(preflight, /c\.column_name\s*=\s*column_name/);
assert.match(organizationDetail, /d680fe7c-091f-4c3a-aa3f-4a1dd6afa145/);
assert.match(organizationDetail, /run_RUNTIME_PAIR_20261202/);
for (const id of [
  "6a4825e2-cd7b-48ba-9c32-d1f4e0b95dfb",
  "227114d2-311d-48b8-9b04-3d7059e6d42a",
  "e13cf412-e088-4a81-8a3f-30818d3c4033",
]) assert.match(organizationDetail, new RegExp(id));
assert.match(organizationDetail, /repair-employee-attendance-manifest/);
assert.match(organizationDetail, /dry_run: true/);
assert.match(organizationDetail, /dry_run: false/);
assert.match(organizationDetail, /attendanceDryRunProven/);
assert.match(organizationDetail, /cleanup.*dry_run: true/s);
console.log("employee attendance disposable tracking contract: PASS");
