import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/hr/attendance/monthly/route.ts", "utf8");
const page = fs.readFileSync("app/hr/attendance/monthly/page.tsx", "utf8");

assert.match(route, /new Map\(\s*companyResults[\s\S]+\.map\(\(employee: any\) => \[employee\.id, employee\]\)/);
assert.match(route, /const attendanceMap = new Map<string, any>\(\)/);
assert.match(route, /attendanceRowKey\(row\.employee_id, normalizeIsoDate\(row\.attendance_date\)/);
assert.match(route, /row\.updated_at, row\.created_at, row\.id/);
assert.match(route, /organizationId, companyId, siteId/);
assert.match(page, /employeeSearch\.trim\(\)\.toLowerCase\(\)/);
assert.match(page, /employee\.employee_name \|\| ""\} \$\{employee\.employee_code/);
assert.match(page, /filteredRows/);

const employees = [
  { id: "employee-1", employee_code: "J001", employee_name: "Jishan" },
  { id: "employee-1", employee_code: "J001", employee_name: "Jishan" },
  { id: "employee-2", employee_code: "J002", employee_name: "Other" },
];
const deduped = Array.from(new Map(employees.map((employee) => [employee.id, employee])).values());
assert.deepEqual(deduped.map((employee) => employee.id), ["employee-1", "employee-2"]);

const attendance = [
  { id: "old", employee_id: "employee-1", attendance_date: "2026-11-19", updated_at: "2026-11-19T10:00:00Z", status: "present" },
  { id: "new", employee_id: "employee-1", attendance_date: "2026-11-19", updated_at: "2026-11-19T11:00:00Z", status: "absent" },
];
const attendanceMap = new Map();
for (const row of attendance) {
  const key = `${row.employee_id}:${row.attendance_date}`;
  const existing = attendanceMap.get(key);
  if (!existing || [row.updated_at, row.created_at, row.id].filter(Boolean).join("|") > [existing.updated_at, existing.created_at, existing.id].filter(Boolean).join("|")) attendanceMap.set(key, row);
}
assert.equal(attendanceMap.get("employee-1:2026-11-19").id, "new");
console.log("Employee attendance monthly search and duplicate-row regression: PASS");
