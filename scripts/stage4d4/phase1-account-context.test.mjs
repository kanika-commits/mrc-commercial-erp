import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import { loadActiveAccountContext } from "../../lib/serverAccountAccess.ts";

const state = { queries: [] };
const users = {
  owner: { id: "owner-a", email: "owner@example.test" },
  admin: { id: "admin-a", email: "admin@example.test" },
};

function query(table) {
  if (table === "labour_site_configurations" || table === "labour_organization_configurations") {
    throw new Error(`Phase 1 must not query ${table}`);
  }
  let rows = table === "profiles"
    ? Object.values(users).map((user) => ({ id: user.id, email: user.email, full_name: "Synthetic User", status: "active" }))
    : table === "user_roles"
      ? [{ user_id: "owner-a", role_id: "role-owner" }, { user_id: "admin-a", role_id: "role-admin" }]
      : table === "roles"
        ? [{ id: "role-owner", role_code: "platform_owner", status: "active" }, { id: "role-admin", role_code: "super_admin", status: "active" }]
        : table === "role_permissions"
          ? [{ role_id: "role-admin", module_code: "organizations", action_code: "view", allowed: true }]
          : table === "user_access_assignments"
            ? [{ user_id: "admin-a", organization_id: "org-a", company_id: null, site_id: null }]
            : table === "organizations"
              ? [{ id: "org-a", status: "active" }]
              : [];
  const filters = [];
  const q = {
    select(selection) { state.queries.push({ table, selection }); return q; },
    eq(key, value) { filters.push([key, value]); rows = rows.filter((row) => row[key] === value); return q; },
    in(key, values) { filters.push([key, values]); rows = rows.filter((row) => values.includes(row[key])); return q; },
    order() { return q; },
    limit() { return q; },
    maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); },
    then(resolve, reject) { return Promise.resolve({ data: rows, error: null }).then(resolve, reject); },
  };
  return q;
}

const admin = { from: query };

beforeEach(() => { state.queries = []; });

describe("Phase 1 account context", () => {
  it("loads Platform Owner access without querying optional employee linking", async () => {
    const context = await loadActiveAccountContext(admin, users.owner);
    expect(context.isGlobalAccess).toBe(true);
    expect(context.roleCodes).toEqual(["platform_owner"]);
    expect(state.queries.some((query) => query.table === "hr_employees")).toBe(false);
  });

  it("loads tenant Super Admin access without hr_employees.user_id", async () => {
    const context = await loadActiveAccountContext(admin, users.admin);
    expect(context.isGlobalAccess).toBe(false);
    expect(context.roleCodes).toEqual(["super_admin"]);
    expect(context.organizations).toEqual(["org-a"]);
    expect(context.permissions.some((permission) => permission.module_code.startsWith("labour"))).toBe(false);
    expect(state.queries.some((query) => query.table === "hr_employees")).toBe(false);
    expect(state.queries.some((query) => query.table.startsWith("labour_"))).toBe(false);
  });

  it("keeps the optional HR employee schema unavailable instead of exposing a raw missing-column error", () => {
    const source = fs.readFileSync(new URL("../../app/api/hr/employees/route.ts", import.meta.url), "utf8");
    expect(source).toContain('code: "HR_SCHEMA_UNAVAILABLE"');
    expect(source).toContain("isMissingHrSchemaError(error)");
    expect(source).toContain("status: 503");
  });
});
