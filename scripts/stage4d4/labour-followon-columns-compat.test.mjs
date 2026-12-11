import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202612010013_labour_attendance_followon_columns_compat.sql", "utf8");

describe("Labour follow-on column compatibility", () => {
  it("repairs only the catalog-confirmed missing columns", () => {
    expect(migration).toContain("labour_attendance_date_documents");
    expect(migration).toContain("add column if not exists organization_id uuid");
    expect(migration).toContain("add column if not exists period_id uuid");
    expect(migration).toContain("add column if not exists storage_bucket text");
    expect(migration).toContain("add column if not exists storage_key text");
    expect(migration).toContain("add column if not exists submission_version_id uuid");
    expect(migration).toContain("add column if not exists labour_worker_id uuid");
  });

  it("fails closed on existing rows and uses server-only access", () => {
    expect(migration).toContain("Cannot harden labour_attendance_date_documents");
    expect(migration).toContain("Cannot harden labour_attendance_submission_version_rows");
    expect(migration).toContain("revoke all on table public.labour_attendance_date_documents, public.labour_attendance_submission_version_rows from public, anon, authenticated");
    expect(migration).toContain("grant all on table public.labour_attendance_date_documents to service_role");
    expect(migration).not.toMatch(/insert into public\.(erp_modules|role_permissions|user_permissions|organization_modules)/i);
  });
});
