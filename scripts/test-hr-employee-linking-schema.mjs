import fs from "node:fs";

const usersRoute = fs.readFileSync("app/api/hr/employees/users/route.ts", "utf8");
const employeeRoute = fs.readFileSync("app/api/hr/employees/[id]/route.ts", "utf8");
const employeePage = fs.readFileSync("app/hr/employees/[id]/page.tsx", "utf8");

if (/from\("hr_employees"\)[\s\S]{0,180}select\([^)]*\buser_id\b/.test(usersRoute)) {
  throw new Error("Employee user lookup must not select the removed hr_employees.user_id column.");
}
if (usersRoute.includes('.select("id, email")') === false || !usersRoute.includes("linked_employee_id")) {
  throw new Error("Employee linking lookup must use the email-backed profile model.");
}
const duplicateValidation = employeeRoute.slice(employeeRoute.indexOf("const { data: duplicate"), employeeRoute.indexOf("return null", employeeRoute.indexOf("const { data: duplicate")));
if (duplicateValidation.includes('.eq("user_id", userId)')) {
  throw new Error("Duplicate employee-link validation must not query hr_employees.user_id.");
}
if (!duplicateValidation.includes('.ilike("email", profile.email)')) {
  throw new Error("Duplicate employee-link validation must remain email-scoped.");
}
if (!employeePage.includes("user.linked_employee_id === employee?.id")) {
  throw new Error("Employee detail must resolve the optional link through the actual model.");
}

console.log("PASS: Employee Master uses email-backed optional profile linking without hr_employees.user_id");
