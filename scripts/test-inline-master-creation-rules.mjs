import assert from "node:assert/strict";
import fs from "node:fs";

const departmentApi = fs.readFileSync("app/api/hr/departments/route.ts", "utf8");
const designationApi = fs.readFileSync("app/api/hr/designations/route.ts", "utf8");
const employeeForm = fs.readFileSync("components/hr/EmployeeForm.tsx", "utf8");
const employeeEdit = fs.readFileSync("app/hr/employees/[id]/edit/page.tsx", "utf8");

assert.match(departmentApi, /requirePermission\(request, MODULE_CODE, "add"\)/);
assert.match(departmentApi, /resolveWriteOrganizationId/);
assert.match(departmentApi, /eq\("organization_id", organizationId\)/);
assert.match(departmentApi, /Department name already exists for this organization/);
assert.match(designationApi, /requirePermission\(request, MODULE_CODE, "add"\)/);
assert.match(designationApi, /department\.organization_id !== organizationId/);
assert.match(designationApi, /Designation name already exists for this organization/);
assert.match(employeeForm, /can\(access\?\.permissions \|\| \[\], "hr_departments", "add"\)/);
assert.match(employeeForm, /\+ Add Department/);
assert.match(employeeForm, /createdDepartments/);
assert.match(employeeForm, /setForm\(\(current\) => \(\{ \.\.\.current, department_id: created\.id \}\)\)/);
assert.match(employeeEdit, /can\(access\?\.permissions \|\| \[\], "hr_designations", "add"\)/);
assert.match(employeeEdit, /\+ Add/);
assert.match(employeeEdit, /createdDesignations/);
assert.match(employeeEdit, /department_id: employee\?\.department_id \|\| null/);
console.log("Inline department/designation creation and tenant-boundary rules passed.");
