import { beforeEach, describe, expect, it } from "vitest";

import { loadActiveAccountContext } from "../../lib/serverAccountAccess.ts";

const user = { id: "user-a", email: "a@example.test" };
const rows = {
  profiles: [{ id: "user-a", email: user.email, full_name: "A User", status: "active" }],
  user_roles: [
    { user_id: "user-a", role_id: "role-a", organization_id: "org-a" },
    { user_id: "user-a", role_id: "role-b", organization_id: "org-b" },
    { user_id: "user-a", role_id: "role-owner", organization_id: null },
  ],
  roles: [
    { id: "role-a", role_code: "super_admin", status: "active", organization_id: "org-a" },
    { id: "role-b", role_code: "super_admin", status: "active", organization_id: "org-b" },
    { id: "role-owner", role_code: "platform_owner", status: "active", organization_id: null },
  ],
  role_permissions: [
    { role_id: "role-a", organization_id: "org-a", module_code: "companies", action_code: "view", allowed: true },
    { role_id: "role-b", organization_id: "org-b", module_code: "work_orders", action_code: "edit", allowed: true },
  ],
  user_permissions: [{ user_id: "user-a", module_code: "work_orders", action_code: "view", allowed: true }],
  user_access_assignments: [
    { user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" },
    { user_id: "user-a", organization_id: "org-b", company_id: "company-b", site_id: "site-b" },
  ],
  organizations: [
    { id: "org-a", status: "active" },
    { id: "org-b", status: "active" },
  ],
  organization_modules: [
    { organization_id: "org-a", module_code: "companies", enabled: true },
    { organization_id: "org-b", module_code: "work_orders", enabled: true },
  ],
  organization_user_permissions: [],
};

function query(table) {
  let data = (rows[table] || []).map((row) => ({ ...row }));
  const builder = {
    select() { return builder; },
    eq(column, value) { data = data.filter((row) => row[column] === value); return builder; },
    in(column, values) { data = data.filter((row) => values.includes(row[column])); return builder; },
    order() { return builder; },
    maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data, error: null }).then(resolve, reject); },
  };
  return builder;
}

const admin = { from: query };

beforeEach(() => {
  rows.user_permissions = [{ user_id: "user-a", module_code: "work_orders", action_code: "view", allowed: true }];
  rows.organization_user_permissions = [];
});

describe("organization-scoped account access", () => {
  it("returns an enabled tenant module only alongside its organization permission", async () => {
    rows.organization_modules.push({ organization_id: "org-a", module_code: "hr_employees", enabled: true });
    rows.role_permissions.push({ role_id: "role-a", organization_id: "org-a", module_code: "hr_employees", action_code: "view", allowed: true });
    try {
      const context = await loadActiveAccountContext(admin, user, { organizationId: "org-a" });
      expect(context.enabledModules).toContain("hr_employees");
      expect(context.permissions).toContainEqual({ module_code: "hr_employees", action_code: "view", allowed: true });
    } finally {
      rows.organization_modules.pop();
      rows.role_permissions.pop();
    }
  });

  it("accepts a legacy unscoped role assignment only when the role itself belongs to Org A", async () => {
    rows.user_roles = [{ user_id: "user-a", role_id: "role-a", organization_id: null }];
    rows.roles = [{ id: "role-a", role_code: "super_admin", status: "active", organization_id: "org-a" }];
    rows.role_permissions = [{ role_id: "role-a", organization_id: "org-a", module_code: "hr_employees", action_code: "view", allowed: true }];
    rows.organization_modules = [{ organization_id: "org-a", module_code: "hr_employees", enabled: true }];
    try {
      const context = await loadActiveAccountContext(admin, user, { organizationId: "org-a" });
      expect(context.enabledModules).toEqual(["hr_employees"]);
      expect(context.permissions).toEqual([{ module_code: "hr_employees", action_code: "view", allowed: true }]);
      const visibleModuleCodes = context.enabledModules.filter((moduleCode) =>
        context.permissions.some((permission) => permission.module_code === moduleCode && permission.action_code === "view" && permission.allowed),
      );
      expect(visibleModuleCodes).toEqual(["hr_employees"]);
      const orgBContext = await loadActiveAccountContext(admin, user, { organizationId: "org-b" });
      expect(orgBContext.permissions).toEqual([]);
      expect(orgBContext.enabledModules).toEqual([]);
    } finally {
      rows.user_roles = [
        { user_id: "user-a", role_id: "role-a", organization_id: "org-a" },
        { user_id: "user-a", role_id: "role-b", organization_id: "org-b" },
        { user_id: "user-a", role_id: "role-owner", organization_id: null },
      ];
      rows.roles = [
        { id: "role-a", role_code: "super_admin", status: "active", organization_id: "org-a" },
        { id: "role-b", role_code: "super_admin", status: "active", organization_id: "org-b" },
        { id: "role-owner", role_code: "platform_owner", status: "active", organization_id: null },
      ];
      rows.role_permissions = [
        { role_id: "role-a", organization_id: "org-a", module_code: "companies", action_code: "view", allowed: true },
        { role_id: "role-b", organization_id: "org-b", module_code: "work_orders", action_code: "edit", allowed: true },
      ];
      rows.organization_modules = [
        { organization_id: "org-a", module_code: "companies", enabled: true },
        { organization_id: "org-b", module_code: "work_orders", enabled: true },
      ];
    }
  });

  it("loads only Org A roles, permissions, assignments, and modules", async () => {
    const context = await loadActiveAccountContext(admin, user, { organizationId: "org-a" });

    expect(context).not.toHaveProperty("response");
    expect(context.roleCodes).toContain("super_admin");
    expect(context.roleCodes).toContain("platform_owner");
    expect(context.permissions).toEqual([
      { module_code: "companies", action_code: "view", allowed: true },
      { module_code: "companies", action_code: "add", allowed: true },
      { module_code: "companies", action_code: "edit", allowed: true },
      { module_code: "companies", action_code: "delete", allowed: true },
    ]);
    expect(context.organizations).toEqual(["org-a"]);
    expect(context.companies).toEqual(["company-a"]);
    expect(context.enabledModules).toEqual(["companies"]);
    expect(context.isGlobalAccess).toBe(false);
  });

  it("does not let a global Platform Owner wildcard become tenant permission", async () => {
    const context = await loadActiveAccountContext(admin, user, { organizationId: "org-a" });

    expect(context.roleCodes).toContain("platform_owner");
    expect(context.permissions).not.toContainEqual({ module_code: "*", action_code: "*", allowed: true });
    expect(context.isGlobalAccess).toBe(false);
  });

  it("applies only an explicit organization-scoped override and denies it in another tenant", async () => {
    rows.user_roles = [{ user_id: "user-a", role_id: "role-a", organization_id: null }];
    rows.roles = [{ id: "role-a", role_code: "hr_manager", status: "active", organization_id: null }];
    rows.role_permissions = [];
    rows.user_permissions = [];
    rows.organization_modules = [
      { organization_id: "org-a", module_code: "hr", enabled: true },
      { organization_id: "org-b", module_code: "hr", enabled: true },
    ];
    rows.organization_user_permissions = [
      { user_id: "user-a", organization_id: "org-a", module_code: "hr_attendance_approval", action_code: "view", allowed: true },
      { user_id: "user-a", organization_id: "org-a", module_code: "hr_attendance_approval", action_code: "approve", allowed: true },
      { user_id: "user-a", organization_id: "org-a", module_code: "hr_attendance_approval", action_code: "reject", allowed: true },
    ];
    rows.user_access_assignments = [
      { user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" },
      { user_id: "user-a", organization_id: "org-b", company_id: "company-b", site_id: "site-b" },
    ];
    const orgA = await loadActiveAccountContext(admin, user, { organizationId: "org-a" });
    expect(orgA.permissions).toEqual(expect.arrayContaining([
      { module_code: "hr_attendance_approval", action_code: "view", allowed: true },
      { module_code: "hr_attendance_approval", action_code: "approve", allowed: true },
      { module_code: "hr_attendance_approval", action_code: "reject", allowed: true },
    ]));
    const orgB = await loadActiveAccountContext(admin, user, { organizationId: "org-b" });
    expect(orgB.permissions).not.toEqual(expect.arrayContaining([{ module_code: "hr_attendance_approval", action_code: "view", allowed: true }]));
    rows.user_roles = [
      { user_id: "user-a", role_id: "role-a", organization_id: "org-a" },
      { user_id: "user-a", role_id: "role-b", organization_id: "org-b" },
      { user_id: "user-a", role_id: "role-owner", organization_id: null },
    ];
    rows.roles = [
      { id: "role-a", role_code: "super_admin", status: "active", organization_id: "org-a" },
      { id: "role-b", role_code: "super_admin", status: "active", organization_id: "org-b" },
      { id: "role-owner", role_code: "platform_owner", status: "active", organization_id: null },
    ];
    rows.role_permissions = [
      { role_id: "role-a", organization_id: "org-a", module_code: "companies", action_code: "view", allowed: true },
      { role_id: "role-b", organization_id: "org-b", module_code: "work_orders", action_code: "edit", allowed: true },
    ];
    rows.organization_modules = [
      { organization_id: "org-a", module_code: "companies", enabled: true },
      { organization_id: "org-b", module_code: "work_orders", enabled: true },
    ];
    rows.user_access_assignments = [
      { user_id: "user-a", organization_id: "org-a", company_id: "company-a", site_id: "site-a" },
      { user_id: "user-a", organization_id: "org-b", company_id: "company-b", site_id: "site-b" },
    ];
  });

  it("keeps existing access when the optional scoped table is absent", async () => {
    const absentTableAdmin = {
      from(table) {
        const builder = query(table);
        if (table === "organization_user_permissions") {
          builder.then = (resolve) => Promise.resolve({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.organization_user_permissions' in the schema cache" } }).then(resolve);
        }
        return builder;
      },
    };
    const context = await loadActiveAccountContext(absentTableAdmin, user, { organizationId: "org-a" });
    expect(context).not.toHaveProperty("response");
    expect(context.permissions).toContainEqual({ module_code: "companies", action_code: "view", allowed: true });
    expect(context.permissions.some((permission) => permission.module_code === "hr_attendance_approval")).toBe(false);
  });

  it("fails closed for an unrelated schema-cache error", async () => {
    const brokenAdmin = {
      from(table) {
        const builder = query(table);
        if (table === "organization_user_permissions") {
          builder.then = (resolve) => Promise.resolve({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.other_table' in the schema cache" } }).then(resolve);
        }
        return builder;
      },
    };
    await expect(loadActiveAccountContext(brokenAdmin, user, { organizationId: "org-a" })).rejects.toMatchObject({ code: "PGRST205" });
  });

  it("keeps the global Platform Owner path separate", async () => {
    const context = await loadActiveAccountContext(admin, user);

    expect(context.isGlobalAccess).toBe(true);
    expect(context.permissions).toEqual([{ module_code: "*", action_code: "*", allowed: true }]);
  });

  it("fails closed when the organization-scoped role columns are unavailable", async () => {
    const missingSchemaAdmin = {
      from(table) {
        const builder = query(table);
        if (table === "user_roles") {
          builder.then = (resolve) => Promise.resolve({ data: null, error: { code: "42703" } }).then(resolve);
        }
        return builder;
      },
    };

    const context = await loadActiveAccountContext(missingSchemaAdmin, user, { organizationId: "org-a" });
    expect(context.response.status).toBe(503);
    expect(await context.response.json()).toMatchObject({ code: "ORG_ROLE_SCHEMA_UNAVAILABLE" });
  });

  it("fails closed for an organization that is not in the account scope", async () => {
    const context = await loadActiveAccountContext(admin, user, { organizationId: "org-c" });

    expect(context).toHaveProperty("response");
    expect(context.response.status).toBe(403);
  });
});
