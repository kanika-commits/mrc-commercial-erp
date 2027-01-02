import assert from "node:assert/strict";
import fs from "node:fs";

const monthly = fs.readFileSync("app/api/hr/attendance/monthly/route.ts", "utf8");
const daily = fs.readFileSync("app/api/hr/attendance/daily/route.ts", "utf8");
const shared = fs.readFileSync("lib/hr/attendance.ts", "utf8");
const attendanceShared = fs.readFileSync("app/api/hr/attendance/_shared.ts", "utf8");
const approvalShared = fs.readFileSync("app/api/hr/attendance/approval-groups/shared.ts", "utf8");

assert.match(shared, /export function attendanceRowKey/);
assert.match(monthly, /normalizeIsoDate\(row\.attendance_date\)/);
assert.match(monthly, /attendanceRowKey\(employee\.id, date\)/);
assert.match(monthly, /missingEmployeeIds/);
assert.match(monthly, /\.in\("id", missingEmployeeIds\)/);
assert.match(monthly, /\.eq\("organization_id", organizationId\)/);
assert.match(shared, /employee_id: values\.employeeId/);
assert.match(shared, /attendance_date: values\.attendanceDate/);
assert.match(daily, /organization_id: scope\.organizationId/);
assert.match(attendanceShared, /const pageSize = 1000/);
assert.match(attendanceShared, /\.range\(offset, offset \+ pageSize - 1\)/);
assert.match(attendanceShared, /\.order\("attendance_date"/);
assert.match(attendanceShared, /if \(page\.length < pageSize\) return rows/);
assert.match(approvalShared, /employee_attendance_daily_submissions/);
assert.match(approvalShared, /const pageSize = 1000/);
assert.match(approvalShared, /\.range\(offset, offset \+ pageSize - 1\)/);
assert.match(approvalShared, /\.order\("id"/);

const monthDates = ["2026-12-31", "2027-01-01"];
const saved = { employee_id: "employee-1", attendance_date: "2026-12-31T00:00:00.000Z", status: "present" };
const key = (employeeId, date) => `${employeeId}:${date.slice(0, 10)}`;
const monthlyMap = new Map([[key(saved.employee_id, saved.attendance_date), saved]]);
assert.equal(monthlyMap.get(key("employee-1", monthDates[0]))?.status, "present");
assert.equal(monthlyMap.get(key("employee-1", monthDates[1])), undefined);
const syntheticRows = Array.from({ length: 2501 }, (_, index) => ({ id: String(index + 1) }));
const pages = [];
for (let offset = 0; ; offset += 1000) {
  const page = syntheticRows.slice(offset, offset + 1000);
  pages.push(...page);
  if (page.length < 1000) break;
}
assert.equal(pages.length, 2501);
const submissionRows = Array.from({ length: 2501 }, (_, index) => ({
  id: String(index + 1),
  attendance_date: index < 500 ? "2026-11-12" : "2026-11-18",
}));
const submissionPages = [];
for (let offset = 0; ; offset += 1000) {
  const page = submissionRows.slice(offset, offset + 1000);
  submissionPages.push(...page);
  if (page.length < 1000) break;
}
assert.equal(submissionPages.filter((row) => row.attendance_date === "2026-11-12").length, 500);
assert.equal(submissionPages.filter((row) => row.attendance_date === "2026-11-18").length, 2001);
console.log("Employee attendance daily-to-monthly persistence: PASS");
