import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../../supabase/migrations/202611270019_hr_runtime_test_catalog.sql", import.meta.url), "utf8");

const expected = [
  ["hr_employees", "Employee Registration", "/hr/employees"],
  ["reimbursements", "Reimbursements", "/hr/reimbursements"],
  ["hr_attendance", "Mark Attendance", "/hr/attendance/daily"],
  ["hr_attendance_register", "Attendance Register", "/hr/attendance/monthly"],
  ["hr_attendance_approval", "Attendance Approval", "/hr/attendance-approval"],
  ["hr_salary", "Salary", "/hr/employees"],
  ["labour_workspace", "Attendance Workspace", "/labour"],
  ["labour_workers", "Labour Registration", "/labour/workers"],
  ["labour_attendance", "Labour Attendance", "/labour/attendance/daily"],
  ["labour_daily_submission", "Labour Approval", "/labour/approvals"],
];

describe("LOCALTEST HR catalog migration", () => {
  it("seeds exactly the ten runtime-test catalog definitions", () => {
    for (const [code, label, route] of expected) {
      expect(migration).toContain(`'${code}', '${label}', '${route}'`);
    }
    expect(migration).toContain("on conflict (module_code) do update");
    expect(migration).toContain("status = excluded.status");
    expect(migration.match(/\('hr',/g)).toHaveLength(10);
  });

  it("is catalog-only and excludes internal/obsolete HR entries", () => {
    expect(migration).not.toMatch(/role_permissions|user_permissions|organization_modules|organization_entitlements/i);
    expect(migration).not.toContain("hr_audit");
    expect(migration).not.toContain("hr_employee_document_import");
    expect(migration).toContain("begin;");
    expect(migration).toContain("commit;");
  });
});
