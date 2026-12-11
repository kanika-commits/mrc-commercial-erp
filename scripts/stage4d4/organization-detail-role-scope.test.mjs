import { describe, expect, it } from "vitest";
import fs from "node:fs";

const route = fs.readFileSync(new URL("../../app/api/organizations/[id]/detail/route.ts", import.meta.url), "utf8");
const client = fs.readFileSync(new URL("../../app/organizations/[id]/OrganizationDetailClient.tsx", import.meta.url), "utf8");
const permissions = fs.readFileSync(new URL("../../lib/organizationSuperAdminPermissions.ts", import.meta.url), "utf8");

describe("organization detail role and assignment contracts", () => {
  it("loads only selected-organization role links and role owners, then de-duplicates labels", () => {
    expect(route).toContain('.select("user_id, role_id, organization_id").in("user_id", userIds).eq("organization_id", id)');
    expect(route).toContain('.select("id, role_name, role_code, organization_id").in("id", roleIds).eq("organization_id", id)');
    expect(route).toContain("if (!existing.includes(label))");
  });

  it("does not offer an Enable action when the server reports no active catalog entry", () => {
    expect(client).toContain("const assignmentSupported = module.assignmentSupported === true");
    expect(client).toContain("const canAssign = !nonAssignable && assignmentSupported && (isReady || testOnly)");
    expect(client).toContain("Unavailable: active catalog entry required");
  });

  it("uses explicit organization-scoped actions for tenant role administration", () => {
    expect(permissions).toContain('roles: ["view", "add"]');
    expect(permissions).toContain('permissions: ["view", "edit"]');
    expect(permissions).not.toContain('module_code: "*"');
  });
});
