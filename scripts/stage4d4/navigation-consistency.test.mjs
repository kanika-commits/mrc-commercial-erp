import { describe, expect, it } from "vitest";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

describe("navigation registry consistency", () => {
  it("uses one Platform Owner destination registry for the sidebar and directory", async () => {
    const registry = await import("../../lib/navigationRegistry.ts");
    const sidebar = read("../../components/AppShell.tsx");
    const directory = read("../../app/modules/administration/page.tsx");
    const keys = registry.PLATFORM_OWNER_DESTINATIONS.map((item) => item.key);
    expect(keys).toEqual(["onboarding", "drive", "users", "roles", "permissions", "branding", "activity"]);
    expect(sidebar).toContain("PLATFORM_OWNER_DESTINATIONS.map");
    expect(directory).toContain("PLATFORM_OWNER_DESTINATIONS");
    expect(directory).toContain("isGlobalPlatformOwner ? PLATFORM_OWNER_DESTINATIONS");
    expect(registry.PLATFORM_OWNER_DESTINATIONS.map((item) => item.moduleCode)).toContain("organization_drive");
  });

  it("uses one customer HR registry including customer HR support modules", async () => {
    const registry = await import("../../lib/navigationRegistry.ts");
    const launcher = read("../../app/modules/hr/page.tsx");
    const sidebar = read("../../components/AppShell.tsx");
    const codes = registry.CUSTOMER_HR_NAVIGATION.map((item) => item.moduleCode);
    expect(codes).toEqual([
      "hr_employees", "hr_employee_document_import", "hr_audit", "reimbursements", "hr_attendance", "hr_attendance_register",
      "hr_attendance_approval", "hr_salary", "labour_workspace", "labour_workers",
      "labour_attendance", "labour_daily_submission",
    ]);
    expect(launcher).toContain("CUSTOMER_HR_NAVIGATION");
    expect(sidebar).toContain("CUSTOMER_HR_NAVIGATION");
    expect(codes).not.toContain("labour_site_in");
    expect(codes).not.toContain("labour_engineer_daily");
  });

  it("keeps the fallback inventory unique and treats Organization Drive as control-plane only", async () => {
    const { DEFAULT_MODULE_NAVIGATION } = await import("../../lib/defaultModuleNavigation.ts");
    const keys = DEFAULT_MODULE_NAVIGATION.modules.map((item) => `${item.module_code}::${item.route}`);
    expect(new Set(keys).size).toBe(keys.length);

    const readiness = await import("../../lib/platformModuleReadiness.ts");
    expect(readiness.platformModuleReadiness("organization_drive")).toMatchObject({
      ready: false,
      status: "Platform Owner only",
    });
    expect(readiness.PLATFORM_CONTROL_PLANE_MODULES.some((item) => item.module_code === "organization_drive")).toBe(true);
  });

  it("keeps Tenant Platform on the original organization route beside Drive", async () => {
    const registry = await import("../../lib/navigationRegistry.ts");
    expect(registry.PLATFORM_OWNER_DESTINATIONS).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: "onboarding", label: "Tenant Platform", route: "/organizations" }),
      expect.objectContaining({ key: "drive", route: "/admin/organization-storage" }),
    ]));
  });
});
