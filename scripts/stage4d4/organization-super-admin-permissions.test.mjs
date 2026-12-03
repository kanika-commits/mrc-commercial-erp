import { beforeEach, describe, expect, it } from "vitest";
import { ensureOrganizationSuperAdminModulePermissions } from "../../lib/organizationSuperAdminPermissions.ts";

const rows = {
  roles: [{ id: "role-local", organization_id: "org-local", role_code: "super_admin", status: "active" }],
  role_permissions: [],
};

function query(table) {
  let data = rows[table].map((row) => ({ ...row }));
  const filters = [];
  const builder = {
    select() { return builder; },
    eq(column, value) { filters.push([column, value]); data = data.filter((row) => row[column] === value); return builder; },
    maybeSingle() { return Promise.resolve({ data: data[0] || null, error: null }); },
    update(value) { rows[table].filter((row) => filters.every(([column, expected]) => row[column] === expected)).forEach((row) => Object.assign(row, value)); return builder; },
    insert(value) { rows[table].push({ ...value }); return Promise.resolve({ data: null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data, error: null }).then(resolve, reject); },
  };
  return builder;
}

const admin = { from: query };

beforeEach(() => { rows.role_permissions = []; });

describe("organization Super Admin assignment permissions", () => {
  it("creates only organization-owned permissions for the assigned module", async () => {
    await ensureOrganizationSuperAdminModulePermissions(admin, "org-local", "hr_employees");
    expect(rows.role_permissions).toHaveLength(6);
    expect(rows.role_permissions.every((row) => row.organization_id === "org-local" && row.role_id === "role-local" && row.allowed === true)).toBe(true);
    expect(rows.role_permissions.some((row) => row.module_code === "*" || row.organization_id == null)).toBe(false);
  });

  it("does not create permissions for an unrecognized module", async () => {
    await ensureOrganizationSuperAdminModulePermissions(admin, "org-local", "not-a-catalog-module");
    expect(rows.role_permissions).toEqual([]);
  });

  it("is retry-safe for an existing permission row", async () => {
    rows.role_permissions.push({ organization_id: "org-local", role_id: "role-local", module_code: "hr_salary", action_code: "view", allowed: false });
    await ensureOrganizationSuperAdminModulePermissions(admin, "org-local", "hr_salary");
    await ensureOrganizationSuperAdminModulePermissions(admin, "org-local", "hr_salary");
    expect(rows.role_permissions.filter((row) => row.module_code === "hr_salary")).toHaveLength(4);
    expect(rows.role_permissions.find((row) => row.action_code === "view").allowed).toBe(true);
  });

  it("provisions explicit organization-scoped Item Master actions", async () => {
    await ensureOrganizationSuperAdminModulePermissions(admin, "org-local", "procurement_items");
    expect(rows.role_permissions.map((row) => row.action_code).sort()).toEqual(["add", "delete", "edit", "export", "view"]);
    expect(rows.role_permissions.every((row) => row.organization_id === "org-local" && row.module_code === "procurement_items" && row.allowed === true)).toBe(true);
  });

  it("provisions the exact Purchase and Inventory action maps", async () => {
    const expected = {
      procurement_purchase_orders: ["view", "add", "edit", "approve", "reject", "export"],
      procurement_purchase_queue: ["view", "take_up"],
      procurement_goods_receipts: ["view", "add", "edit", "approve", "export"],
      procurement_inventory: ["view", "add", "edit", "approve", "export"],
      procurement_purchase_order_approval: ["view", "approve", "reject"],
    };

    for (const [moduleCode, actions] of Object.entries(expected)) {
      rows.role_permissions = [];
      await ensureOrganizationSuperAdminModulePermissions(admin, "org-local", moduleCode);
      expect(rows.role_permissions.map((row) => row.action_code).sort()).toEqual([...actions].sort());
      expect(rows.role_permissions.every((row) => row.organization_id === "org-local" && row.role_id === "role-local" && row.module_code === moduleCode && row.allowed === true)).toBe(true);
    }
  });
});
