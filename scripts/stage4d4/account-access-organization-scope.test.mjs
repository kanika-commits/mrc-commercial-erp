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

  it("keeps the global Platform Owner path separate", async () => {
    const context = await loadActiveAccountContext(admin, user);

    expect(context.isGlobalAccess).toBe(true);
    expect(context.permissions).toEqual([{ module_code: "*", action_code: "*", allowed: true }]);
  });

  it("uses the legacy role adapter only within an explicit organization assignment", async () => {
    let userRoleCalls = 0;
    const missingSchemaAdmin = {
      from(table) {
        const builder = query(table);
        if (table === "user_roles") {
          userRoleCalls += 1;
          if (userRoleCalls === 1) {
            builder.then = (resolve) => Promise.resolve({ data: null, error: { code: "42703" } }).then(resolve);
          }
        }
        return builder;
      },
    };

    const context = await loadActiveAccountContext(missingSchemaAdmin, user, { organizationId: "org-a" });
    expect(context).not.toHaveProperty("response");
    expect(context.organizations).toEqual(["org-a"]);
    expect(context.permissions).toContainEqual({ module_code: "companies", action_code: "view", allowed: true });
    expect(context.permissions).not.toContainEqual({ module_code: "*", action_code: "*", allowed: true });
    const foreign = await loadActiveAccountContext(missingSchemaAdmin, user, { organizationId: "org-c" });
    expect(foreign).toHaveProperty("response");
    expect(foreign.response.status).toBe(403);
  });

  it("fails closed for an organization that is not in the account scope", async () => {
    const context = await loadActiveAccountContext(admin, user, { organizationId: "org-c" });

    expect(context).toHaveProperty("response");
    expect(context.response.status).toBe(403);
  });
});
