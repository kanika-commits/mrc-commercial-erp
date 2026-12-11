import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../../supabase/migrations/202611280009_localtest_super_admin_role_repair.sql", import.meta.url), "utf8");

describe("LOCALTEST Super Admin role repair", () => {
  it("creates an organization-owned role and scoped assignment without global grants", () => {
    expect(migration).toContain("code = 'LOCALTEST'");
    expect(migration).toContain("organization_id, role_name, role_code");
    expect(migration).toContain("set organization_id = v_org_id");
    expect(migration).toContain("where om.organization_id = v_org_id");
    expect(migration).not.toMatch(/user_permissions/i);
    expect(migration).not.toMatch(/insert into public\.role_permissions[\s\S]*organization_id\s*[,)]\s*null/i);
    expect(migration).not.toContain("module_code = '*' ");
    expect(migration).toContain("pg_advisory_xact_lock");
  });
});
