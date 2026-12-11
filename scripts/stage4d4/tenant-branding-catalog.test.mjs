import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../../supabase/migrations/202611290004_tenant_branding_catalog_compat.sql", import.meta.url), "utf8");
const route = fs.readFileSync(new URL("../../app/api/admin/branding/route.ts", import.meta.url), "utf8");

describe("Tenant Branding catalog compatibility", () => {
  it("matches the supported route and remains metadata-only", () => {
    expect(migration).toContain("('administration', 'tenant_branding', 'Tenant Branding', '/admin/branding', 4, 'active')");
    expect(migration).toContain("on conflict (module_code) do update");
    expect(migration.replace(/--.*$/gm, "")).not.toMatch(/organization_modules|role_permissions|user_permissions|\b(grant|revoke)\b/i);
  });

  it("keeps branding organization-scoped in the server route", () => {
    expect(route).toContain('requirePermission(request, "tenant_branding", action)');
    expect(route).toContain("Branding organization does not match the authenticated tenant.");
    expect(route).toContain('organization_id: auth.organization.id');
  });
});
