import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const migration = readFileSync(resolve(root, "supabase/migrations/202612010002_disposable_procurement_tracking_run_id_compat.sql"), "utf8");

describe("disposable Procurement tracking compatibility", () => {
  it("replaces the installed trigger function transactionally", () => {
    expect(migration).toMatch(/begin;[\s\S]+create or replace function public\.track_disposable_procurement_test_row\(\)[\s\S]+commit;/i);
    expect(migration).toContain("set search_path = public, pg_temp");
  });

  it("qualifies trigger variables so run_id cannot be confused with a target column", () => {
    expect(migration).toContain("v_run_id text;");
    expect(migration).toContain("into v_run_id");
    expect(migration).toContain("values (v_organization_id, v_run_id, tg_table_name, v_record_id)");
    expect(migration).not.toMatch(/values \(organization_id, run_id, tg_table_name, record_id\)/);
  });

  it("preserves service-role-only execution and does not seed access", () => {
    expect(migration).toContain("revoke all on function public.track_disposable_procurement_test_row() from public, anon, authenticated");
    expect(migration).toContain("grant execute on function public.track_disposable_procurement_test_row() to service_role");
    expect(migration).not.toMatch(/insert into public\.(roles|role_permissions|user_permissions|organization_modules)/i);
  });
});
