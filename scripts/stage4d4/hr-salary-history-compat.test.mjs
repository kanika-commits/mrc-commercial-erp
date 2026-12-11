import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const migration = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/202611270014_employee_salary_history_compat.sql"),
  "utf8",
);

describe("employee salary-history compatibility migration", () => {
  it("requires the existing employee parent", () => {
    expect(migration).toContain("to_regclass('public.hr_employees') is null");
  });

  it("preserves the salary-history shape and indexes", () => {
    for (const token of [
      "employee_salary_history",
      "organization_id uuid not null",
      "employee_id uuid not null",
      "revision_type text not null",
      "effective_from date not null",
      "employee_salary_history_current_once_idx",
      "employee_salary_history_revision_no_idx",
      "employee_salary_history_import_reference_idx",
      "employee_salary_history_employee_date_idx",
      "employee_salary_history_organization_date_idx",
    ]) expect(migration).toContain(token);
  });

  it("is server-only and does not copy permissions", () => {
    expect(migration).toContain("enable row level security");
    expect(migration).toContain("revoke all on table public.employee_salary_history from public, anon, authenticated");
    expect(migration).toContain("grant all on table public.employee_salary_history to service_role");
    expect(migration).not.toMatch(/insert into public\.(erp_modules|role_permissions|user_permissions|organization_modules)/i);
    expect(migration).not.toMatch(/grant .*\b(anon|authenticated)\b/i);
  });
});
