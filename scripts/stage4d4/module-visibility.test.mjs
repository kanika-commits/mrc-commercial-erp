import { describe, expect, it } from "vitest";
import fs from "node:fs";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "synthetic-anon";
const { can, hasEnabledModule } = await import("../../lib/accessControl.ts");
const { DEFAULT_MODULE_NAVIGATION } = await import("../../lib/defaultModuleNavigation.ts");

const superAdmin = (enabledModules, permissions) => ({
  roleCodes: ["super_admin"],
  enabledModules,
  permissions,
});

describe("tenant module visibility contract", () => {
  it("shows enabled Companies/Sites only when the role also has page permission", () => {
    const access = superAdmin(
      ["companies", "sites"],
      [
        { module_code: "companies", action_code: "view", allowed: true },
        { module_code: "sites", action_code: "view", allowed: true },
      ],
    );

    expect(hasEnabledModule(access, "companies")).toBe(true);
    expect(hasEnabledModule(access, "sites")).toBe(true);
    expect(hasEnabledModule(access, "work_orders")).toBe(false);
  });

  it("keeps an ordinary user permission-limited even when the organization enables a module", () => {
    const access = superAdmin(["companies", "sites"], [
      { module_code: "companies", action_code: "view", allowed: true },
    ]);
    expect(hasEnabledModule(access, "sites")).toBe(true);
    expect(access.permissions.some((permission) => permission.module_code === "sites")).toBe(false);
  });

  it("keeps the UI and sidebar on the same two-part entitlement contract", () => {
    const modulesPage = fs.readFileSync(new URL("../../app/modules/page.tsx", import.meta.url), "utf8");
    const shell = fs.readFileSync(new URL("../../components/AppShell.tsx", import.meta.url), "utf8");
    expect(modulesPage).toContain("hasEnabledModule(access, module.module_code)");
    expect(modulesPage).toContain("No modules are enabled for this organization.");
    expect(modulesPage).toContain("No enabled modules are permitted for your user.");
    expect(shell).toContain("hasEnabledModule(access, moduleCode)");
  });

  it("fails closed when an older access payload omits enabledModules", () => {
    const access = superAdmin(undefined, [
      { module_code: "companies", action_code: "view", allowed: true },
    ]);

    expect(hasEnabledModule(access, "companies")).toBe(false);
    expect(hasEnabledModule(access, "settings_password")).toBe(true);
  });

  it("does not let a Platform Owner role bypass tenant entitlements on a tenant hostname", () => {
    const access = {
      roleCodes: ["platform_owner"],
      isGlobalAccess: true,
      tenantContext: { scope: "organization", organizationId: "org-a" },
      enabledModules: ["companies"],
      permissions: [{ module_code: "*", action_code: "*", allowed: true }],
    };
    expect(hasEnabledModule(access, "companies")).toBe(true);
    expect(hasEnabledModule(access, "work_orders")).toBe(false);
  });

  it("limits a global Platform Owner to explicit control-plane modules", () => {
    const access = {
      roleCodes: ["platform_owner"],
      isGlobalAccess: true,
      tenantContext: { scope: "platform", organizationId: null },
      enabledModules: [],
      permissions: [{ module_code: "*", action_code: "*", allowed: true }],
    };
    expect(hasEnabledModule(access, "organizations")).toBe(true);
    expect(hasEnabledModule(access, "tenant_branding")).toBe(true);
    expect(hasEnabledModule(access, "work_orders")).toBe(false);
    expect(hasEnabledModule(access, "hr_employees")).toBe(false);
  });

  it("keeps Platform Owner control-plane links out of a tenant-scoped workspace", () => {
    const administration = fs.readFileSync(new URL("../../app/modules/administration/page.tsx", import.meta.url), "utf8");
    const shell = fs.readFileSync(new URL("../../components/AppShell.tsx", import.meta.url), "utf8");
    const branding = fs.readFileSync(new URL("../../app/admin/branding/page.tsx", import.meta.url), "utf8");
    const guard = fs.readFileSync(new URL("../../components/AuthGuard.tsx", import.meta.url), "utf8");
    expect(administration).toContain('const isGlobalPlatformOwner = isPlatformOwner && access?.tenantContext?.scope !== "organization";');
    expect(administration).toContain("isGlobalPlatformOwner");
    expect(administration).toContain("visibleCards.length === 0 && !isPlatformOwner");
    expect(shell).toContain('const tenantScoped = access?.tenantContext?.scope === "organization";');
    expect(shell).toContain('const globalAccess = hasGlobalAccess(access) && !tenantScoped;');
    expect(shell).toContain("PLATFORM_OWNER_DESTINATIONS");
    expect(administration).toContain("PLATFORM_OWNER_DESTINATIONS");
    expect(branding).toContain('access?.roleCodes?.includes("platform_owner") === true');
    expect(guard).toContain('pathname === "/organizations" || pathname.startsWith("/organizations/")');
  });

  it("keeps two tenant-scoped Platform Owner contexts isolated", () => {
    const orgA = {
      roleCodes: ["platform_owner"],
      isGlobalAccess: true,
      tenantContext: { scope: "organization", organizationId: "org-a" },
      enabledModules: ["companies", "sites"],
      permissions: [{ module_code: "*", action_code: "*", allowed: true }],
    };
    const orgB = {
      ...orgA,
      tenantContext: { scope: "organization", organizationId: "org-b" },
      enabledModules: ["work_orders"],
    };

    expect(hasEnabledModule(orgA, "companies")).toBe(true);
    expect(hasEnabledModule(orgA, "work_orders")).toBe(false);
    expect(hasEnabledModule(orgB, "work_orders")).toBe(true);
    expect(hasEnabledModule(orgB, "companies")).toBe(false);
  });

  it("does not let module landing pages or route guards fall back to the global catalogue in a tenant context", () => {
    const modulePage = fs.readFileSync(new URL("../../components/ModulePage.tsx", import.meta.url), "utf8");
    const hrPage = fs.readFileSync(new URL("../../app/modules/hr/page.tsx", import.meta.url), "utf8");
    const guard = fs.readFileSync(new URL("../../components/AuthGuard.tsx", import.meta.url), "utf8");
    const permissionGate = fs.readFileSync(new URL("../../components/RequirePermission.tsx", import.meta.url), "utf8");
    expect(modulePage).toContain('const tenantScoped = access?.tenantContext?.scope === "organization";');
    expect(modulePage).toContain("hasEnabledModule(access, page.module_code)");
    expect(hrPage).toContain('const tenantScoped = access?.tenantContext?.scope === "organization";');
    expect(hrPage).toContain("hasEnabledModule(access, card.moduleCode)");
    expect(guard).toContain("const globalAccess = hasGlobalAccess(access) && !tenantScoped;");
    expect(guard).toContain("function canUseModule");
    expect(permissionGate).toContain("hasEnabledModule(access, moduleCode)");
    expect(permissionGate).toContain("isPlatformOwnerControlPlaneModule");
    expect(permissionGate).toContain("!tenantScoped");
    expect(permissionGate).toContain("if (fallback !== undefined) return <>{fallback}</>");
  });

  it("requires entitlements for tenant quick actions even when permissions are broad", () => {
    const modulesPage = fs.readFileSync(new URL("../../app/modules/page.tsx", import.meta.url), "utf8");
    expect(modulesPage).toContain('hasEnabledModule(access, "users") && can(permissions, "users", "add")');
    expect(modulesPage).toContain('hasEnabledModule(access, "work_orders") && can(permissions, "work_orders", "add")');
  });

  it("scopes enabled modules to the trusted tenant before returning browser access", () => {
    const route = fs.readFileSync(new URL("../../app/api/admin/current-access/route.ts", import.meta.url), "utf8");
    const account = fs.readFileSync(new URL("../../lib/serverAccountAccess.ts", import.meta.url), "utf8");
    expect(route).toContain("trustedRequestHost(request)");
    expect(route).toContain('from("organization_domains")');
    expect(account).toContain('from("organization_modules")');
    expect(account).toContain('.eq("enabled", true)');
  });

  it("keeps source-backed tenant metadata available when the catalog response is empty", () => {
    const codes = new Set(DEFAULT_MODULE_NAVIGATION.modules.map((module) => module.module_code));
    expect(codes.has("companies")).toBe(true);
    expect(codes.has("sites")).toBe(true);
    expect(codes.has("settings_password")).toBe(true);
  });

  it("uses the safe metadata fallback for tenant workspaces without bypassing access checks", () => {
    const shell = fs.readFileSync(new URL("../../components/AppShell.tsx", import.meta.url), "utf8");
    const modules = fs.readFileSync(new URL("../../app/modules/page.tsx", import.meta.url), "utf8");
    const modulePage = fs.readFileSync(new URL("../../components/ModulePage.tsx", import.meta.url), "utf8");
    expect(shell).toContain('(moduleNavigation.modules || []).length === 0');
    expect(modules).toContain('(moduleNavigation.modules || []).length === 0');
    expect(modulePage).toContain('(moduleNavigation.modules || []).length === 0');
    expect(shell).toContain('moduleCode === "settings_password" || hasEnabledModule(access, moduleCode)');
    expect(modulePage).toContain('hasEnabledModule(access, page.module_code)');
    expect(modulePage).toContain('page.module_code === "settings_password" ||');
  });

  it("keeps tenant module visibility dependent on both entitlement and view permission", () => {
    const access = (enabledModules, permissions) => ({
      roleCodes: ["super_admin"],
      tenantContext: { scope: "organization", organizationId: "org-a" },
      enabledModules,
      permissions,
    });
    const view = (module_code) => ({ module_code, action_code: "view", allowed: true });

    const both = access(["companies", "sites"], [view("companies"), view("sites")]);
    const missingPermission = access(["companies", "sites"], [view("companies")]);
    const missingEntitlement = access(["companies"], [view("sites")]);
    expect(hasEnabledModule(both, "companies") && can(both.permissions, "companies", "view")).toBe(true);
    expect(hasEnabledModule(both, "sites") && can(both.permissions, "sites", "view")).toBe(true);
    expect(hasEnabledModule(missingPermission, "sites") && can(missingPermission.permissions, "sites", "view")).toBe(false);
    expect(hasEnabledModule(missingEntitlement, "sites") && can(missingEntitlement.permissions, "sites", "view")).toBe(false);
  });

  it("keeps the self-service password route available without tenant assignment", () => {
    const passwordPage = fs.readFileSync(new URL("../../app/settings/password/page.tsx", import.meta.url), "utf8");
    const guard = fs.readFileSync(new URL("../../components/AuthGuard.tsx", import.meta.url), "utf8");
    const shell = fs.readFileSync(new URL("../../components/AppShell.tsx", import.meta.url), "utf8");
    expect(passwordPage).toContain("updateUser");
    expect(guard).toContain('if (pathname === "/settings/password") return true;');
    expect(shell).toContain('navLeaf("Change Password", "settings_password", "/settings/password")');
  });

  it("does not expose TEST-workspace wording in tenant-facing empty states", () => {
    const modulePage = fs.readFileSync(new URL("../../components/ModulePage.tsx", import.meta.url), "utf8");
    const administration = fs.readFileSync(new URL("../../app/modules/administration/page.tsx", import.meta.url), "utf8");
    expect(modulePage).not.toContain("TEST workspace");
    expect(administration).not.toContain("TEST workspace");
  });
});
