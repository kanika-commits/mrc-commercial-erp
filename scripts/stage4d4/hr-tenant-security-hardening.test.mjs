import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const migration = fs.readFileSync(
  path.join(root, "supabase/migrations/202611280007_hr_tenant_server_access_hardening.sql"),
  "utf8",
);

describe("HR tenant security hardening migration", () => {
  it("fails clearly when the HR foundation is incomplete", () => {
    expect(migration).toContain("HR tenant hardening requires");
    expect(migration).toContain("to_regclass(format('public.%I', required_table))");
    expect(migration).toContain("to_regprocedure('public.execute_employee_import_row(uuid,uuid,uuid,text,text)') is not null");
    expect(migration).not.toContain("requires public.execute_employee_import_row");
  });

  it("removes browser table access while retaining the server path", () => {
    expect(migration).toContain("revoke all on table public.%I from public, anon, authenticated");
    expect(migration).toContain("grant all on table public.%I to service_role");
    expect(migration).toContain("enable row level security");
    expect(migration).toContain("revoke all on function public.execute_employee_import_row(uuid, uuid, uuid, text, text)");
    expect(migration).toContain("grant execute on function public.execute_employee_import_row(uuid, uuid, uuid, text, text)");
  });

  it("enforces organization ownership across HR parents and children", () => {
    for (const name of [
      "hr_employees_company_organization_fkey",
      "hr_employees_site_organization_fkey",
      "reimbursement_claims_employee_organization_fkey",
      "reimbursement_documents_claim_organization_fkey",
      "employee_documents_employee_organization_fkey",
      "employee_attendance_employee_organization_fkey",
      "employee_attendance_period_organization_fkey",
      "employee_attendance_policy_layers_policy_organization_fkey",
      "employee_signature_profiles_employee_organization_fkey",
    ]) {
      expect(migration).toContain(name);
    }
    expect(migration).toContain("not valid");
  });

  it("does not grant module permissions or make readiness claims", () => {
    expect(migration).not.toMatch(/insert into public\.(roles|role_permissions|organization_modules)/i);
    expect(migration).not.toContain("force row level security");
  });
});
