import { describe, expect, it } from "vitest";
import fs from "node:fs";

import { platformModuleReadiness } from "../../lib/platformModuleReadiness.ts";
import { resolveWriteOrganizationId } from "../../lib/serverOrganizationScope.ts";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

describe("tenant administration boundary contract", () => {
  it("requires an explicit organization for global writes instead of using a legacy default", () => {
    expect(resolveWriteOrganizationId(null)).toBeNull();
    expect(resolveWriteOrganizationId(null, "org-a")).toBe("org-a");
  });

  it("keeps user administration tenant-scoped while allowing explicit Platform Owner selection", () => {
    const listRoute = read("../../app/api/admin/users/route.ts");
    const detailRoute = read("../../app/api/admin/users/[id]/route.ts");
    expect(listRoute).toContain('requirePermission(request, "users", "view")');
    expect(listRoute).toContain("loadActorOrganizationScope");
    expect(listRoute).toContain("scopedOrganizationsQuery");
    expect(detailRoute).toContain("canAccessTargetUser");
    expect(detailRoute).toContain("validateSubmittedUserScope");
    expect(detailRoute).toContain("actorOrganizationIds");
  });

  it("exposes a Platform Owner-only tenant onboarding control panel entry", () => {
    const page = read("../../app/modules/administration/page.tsx");
    const navigation = read("../../lib/navigationRegistry.ts");
    expect(navigation).toContain("Tenant Platform");
    expect(navigation).toContain('route: "/organizations"');
    expect(page).toContain("isGlobalPlatformOwner");
  });

  it("allows tenant branding only through the authenticated tenant and requires selection for Platform Owner", () => {
    const route = read("../../app/api/admin/branding/route.ts");
    expect(route).toContain('requirePermission(request, "tenant_branding", action)');
    expect(route).toContain("resolveTenantContextForRequest");
    expect(route).toContain('if (requested && requested !== tenant.organizationId)');
    expect(route).toContain('if (!selectedId)');
  });

  it("keeps password change self-service and separate from admin password reset", () => {
    const page = read("../../app/settings/password/page.tsx");
    const adminUserRoute = read("../../app/api/admin/users/[id]/route.ts");
    expect(page).toContain("supabase.auth.updateUser");
    expect(page).not.toContain("/api/admin/users/");
    expect(adminUserRoute).toContain('action !== "reset_password"');
  });

  it("does not expose global role templates as tenant-assignable administration", () => {
    const rolesRoute = read("../../app/api/admin/roles/route.ts");
    const permissionsRoute = read("../../app/api/admin/permissions/route.ts");
    expect(rolesRoute).toContain("requirePlatformOwner");
    expect(permissionsRoute).toContain("requirePlatformOwner");
    expect(platformModuleReadiness("roles").status).toBe("Ready to assign");
    expect(platformModuleReadiness("permissions").status).toBe("Ready to assign");
    expect(platformModuleReadiness("users").status).toBe("Ready to assign");
    expect(platformModuleReadiness("tenant_branding").status).toBe("Ready to assign");
    expect(platformModuleReadiness("settings_password").status).toBe("Self-service");
  });

  it("requires and uses the organization-owned role model for tenant role controls", () => {
    const migration = read("../../supabase/migrations/202611260003_organization_scoped_roles_and_permissions.sql");
    expect(migration).toContain("add column if not exists organization_id uuid");
    expect(migration).toContain("roles_organization_role_code_unique");
    expect(migration).toContain("user_roles_role_organization_fk");
    expect(migration).toContain("role_permissions_role_organization_fk");
    expect(migration).toContain("revoke all on public.roles from public, anon, authenticated");
    expect(migration).toContain("grant all on public.roles to service_role");
    expect(migration).toContain("if not exists (");
    expect(migration).toContain("\nbegin;");
    expect(migration).toMatch(/commit;\s*$/);
    const permissionsRoute = read("../../app/api/admin/permissions/route.ts");
    expect(permissionsRoute).toContain('.eq("organization_id", (permission as any).tenantContext?.organizationId || "")');
    expect(permissionsRoute).toContain('.eq("organization_id", organizationId)');
  });
});
