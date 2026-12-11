import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202612010011_labour_foundation_compat.sql", "utf8");
const importMigration = fs.readFileSync("supabase/migrations/202612010012_labour_attendance_import_foundation_compat.sql", "utf8");

describe("Labour foundation compatibility migration", () => {
  it("creates only source-backed Labour relations and directly written children", () => {
    for (const table of [
      "labour_attendance",
      "labour_site_ins",
      "labour_site_in_engineer_assignments",
      "labour_daily_submissions",
      "labour_daily_submission_events",
      "labour_daily_work_engineer_assignments",
      "labour_organization_configurations",
      "labour_site_configurations",
      "labour_site_override_authorities",
      "labour_site_approval_layers",
      "labour_site_configuration_events",
    ]) expect(migration).toContain(`create table if not exists public.${table}`);
  });

  it("fails closed on parent prerequisites and keeps access service-role-only", () => {
    expect(migration).toContain("Labour compatibility prerequisite is missing");
    expect(migration).toContain("revoke all on table public.%I from public, anon, authenticated");
    expect(migration).toContain("grant all on table public.%I to service_role");
    expect(migration).not.toMatch(/insert into public\.(erp_modules|role_permissions|user_permissions|organization_modules)/i);
  });

  it("keeps organization ownership on every workflow table", () => {
    expect((migration.match(/organization_id uuid not null/g) || []).length).toBeGreaterThanOrEqual(9);
    expect(migration).toContain("enable row level security");
    expect(migration).toContain("begin;");
    expect(migration).toContain("commit;");
  });

  it("breaks the import/attendance cycle without global seeds", () => {
    expect(importMigration).toContain("create table if not exists public.labour_attendance_import_batches");
    expect(importMigration).toContain("create table if not exists public.labour_attendance_import_rows");
    expect(importMigration).not.toMatch(/insert into public\.(erp_modules|role_permissions|user_permissions|organization_modules)/i);
    expect(migration).toContain("labour_attendance_import_rows_attendance_fk");
  });
});
