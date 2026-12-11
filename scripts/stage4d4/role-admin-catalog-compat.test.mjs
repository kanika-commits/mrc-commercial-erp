import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../../supabase/migrations/202611290002_role_admin_catalog_compat.sql", import.meta.url), "utf8");

describe("post-290001 role-admin catalog delta", () => {
  it("adds only idempotent active catalog metadata", () => {
    expect(migration).toContain("on conflict (module_code) do update");
    expect(migration).toContain("('administration', 'roles', 'Roles', '/admin/roles', 3, 'active')");
    expect(migration).toContain("('administration', 'permissions', 'Permissions', '/admin/permissions', 4, 'active')");
    const sql = migration.replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/organization_modules|role_permissions|user_permissions|\b(grant|revoke)\b/i);
  });
});
