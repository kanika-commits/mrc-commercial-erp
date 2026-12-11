import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../../supabase/migrations/202611280008_localtest_super_admin_hr_permissions.sql", import.meta.url), "utf8");

describe("LOCALTEST Super Admin permission repair", () => {
  it("is scoped to enabled LOCALTEST modules and organization-owned roles", () => {
    const sql = migration.replace(/--.*$/gm, "");
    expect(migration).toContain("code = 'LOCALTEST'");
    expect(migration).toContain("om.enabled = true");
    expect(migration).toContain("r.organization_id = o.id");
    expect(migration).toContain("rp.organization_id = e.organization_id");
    expect(sql).not.toMatch(/user_permissions|organization_modules\s*\(/i);
    expect(sql).not.toMatch(/organization_id\s*,\s*role_id\s*,\s*module_code[\s\S]*null/i);
    expect(sql).toContain("where not exists");
  });
});
