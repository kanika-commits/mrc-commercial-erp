import assert from "node:assert/strict";
import fs from "node:fs";

const entitlements = fs.readFileSync("lib/moduleEntitlements.ts", "utf8");
const employeesApi = fs.readFileSync("app/api/hr/employees/route.ts", "utf8");
const salaryApi = fs.readFileSync("app/api/hr/employees/[id]/salary-history/route.ts", "utf8");
const employeePage = fs.readFileSync("app/hr/employees/[id]/page.tsx", "utf8");

assert.match(entitlements, /hr_salary: \["hr"\]/, "Salary must inherit the enabled HR module entitlement");
assert.match(salaryApi, /requireHrTenantPermission\(request, SALARY_MODULE_CODE, "view"\)/, "Salary History must retain salary view permission checks");
assert.match(salaryApi, /tenant\.organizationId/, "Salary History must remain tenant-scoped");
assert.match(employeePage, /can\(permissions, "hr_salary", "view"\)/, "Salary History tab must remain permission-gated");
assert.match(employeesApi, /\.order\("status", \{ ascending: true, nullsFirst: false \}\)/, "Employee list must order status before pagination");
assert.match(employeesApi, /\.order\("employee_name", \{ ascending: true \}\)/, "Employee list must alphabetize within status");
assert.match(employeesApi, /\.range\(from, to\)/, "Employee list must paginate after filters and ordering");

const ordered = [
  { status: "inactive", employee_name: "Zed" },
  { status: "active", employee_name: "Zoe" },
  { status: "active", employee_name: "Adam" },
  { status: "inactive", employee_name: "Bob" },
].sort((a, b) => String(a.status).localeCompare(String(b.status)) || a.employee_name.localeCompare(b.employee_name));
assert.deepEqual(ordered.map((row) => row.employee_name), ["Adam", "Zoe", "Bob", "Zed"]);
console.log("Employee Master salary entitlement and active-first ordering: PASS");
