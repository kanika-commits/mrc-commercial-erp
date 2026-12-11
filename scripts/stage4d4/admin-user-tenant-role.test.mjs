import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const createUser = readFileSync(resolve(root, "app/api/admin/create-user/route.ts"), "utf8");
const accessOptions = readFileSync(resolve(root, "app/api/admin/access-options/route.ts"), "utf8");
const newUser = readFileSync(resolve(root, "app/admin/users/new/page.tsx"), "utf8");
const editUser = readFileSync(resolve(root, "app/admin/users/[id]/page.tsx"), "utf8");

describe("tenant user provisioning boundaries", () => {
  it("requires organization-owned roles and writes organization-scoped user-role links", () => {
    expect(createUser).toContain("role.organization_id");
    expect(createUser).toContain("organization_id: role.organization_id");
    expect(createUser).toContain("Select an organization-owned role");
  });

  it("offers roles only within the selected organization", () => {
    expect(accessOptions).toContain("organization_id, role_name, role_code");
    expect(newUser).toContain("selectedOrganizationIds.includes(role.organization_id)");
    expect(editUser).toContain("selectedOrganizationIds.includes(role.organization_id)");
  });
});
