import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (name) => fs.readFileSync(path.join(root, "supabase/migrations", name), "utf8");
const imports = read("202611270015_hr_import_foundation_compat.sql");
const attendance = read("202611270016_hr_attendance_foundation_compat.sql");
const codes = read("202611270017_hr_employee_codes_and_transfer_compat.sql");
const signatures = read("202611270018_hr_employee_signatures_compat.sql");

describe("HR foundation compatibility migrations", () => {
  it("creates import foundations without browser grants or permission copying", () => {
    for (const table of ["employee_import_batches", "employee_import_rows", "employee_compliance_records", "employee_document_import_batches", "employee_document_import_rows"]) expect(imports).toContain(`public.${table}`);
    expect(imports).toContain("revoke all on table public.%I from public, anon, authenticated");
    expect(imports).toContain("grant all on table public.%I to service_role");
    expect(imports).not.toMatch(/insert into public\.(roles|role_permissions|user_permissions|organization_modules)/i);
    expect(imports).toContain("required_table text;");
    expect(imports).toContain("table_name text;");
  });
  it("creates final attendance workflow tables and service-only access", () => {
    for (const table of ["employee_attendance_periods", "employee_attendance_day_locks", "employee_attendance", "employee_attendance_policies", "employee_attendance_policy_layers", "employee_attendance_post_lock_editors", "employee_attendance_daily_submissions"]) expect(attendance).toContain(`public.${table}`);
    expect(attendance).toContain("level_1_approved");
    expect(attendance).toContain("employee_attendance_policies_site_scope_uidx");
    expect(attendance).toContain("revoke all on table public.%I from public, anon, authenticated");
    expect(attendance).not.toMatch(/insert into public\.(roles|role_permissions|user_permissions)/i);
    expect(attendance).toContain("required_table text;");
    expect(attendance).toContain("table_name text;");
  });
  it("provides organization-scoped code allocation and transfer with no browser RPC grants", () => {
    expect(codes).toContain("next_employee_code_for_organization(p_organization_id uuid)");
    expect(codes).toContain("transfer_hr_employee_atomic(");
    expect(codes).toContain("revoke all on function public.next_employee_code_for_organization(uuid) from public, anon, authenticated");
    expect(codes).toContain("grant execute on function public.transfer_hr_employee_atomic");
    expect(codes).not.toContain("MRC0001");
    expect(codes).toContain("required_table text;");
  });
  it("keeps signatures private and the bucket non-public", () => {
    expect(signatures).toContain("employee_signature_profiles");
    expect(signatures).toContain("revoke all on table public.employee_signature_profiles from public, anon, authenticated");
    expect(signatures).toContain("values ('employee-signatures','employee-signatures',false)");
  });
});
