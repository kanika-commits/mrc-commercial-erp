import { describe, expect, it } from "vitest";
import fs from "node:fs";

const route = fs.readFileSync("app/api/admin/users/[id]/route.ts", "utf8");
const accountAccess = fs.readFileSync("lib/serverAccountAccess.ts", "utf8");

describe("legacy global user_roles compatibility", () => {
  it("falls back to role_id-only reads for user_roles", () => {
    expect(route).toContain('.from("user_roles").select("role_id").eq("user_id", id)');
    expect(accountAccess).toContain('.from("user_roles").select("role_id").eq("user_id", user.id)');
  });

  it("does not write organization_id to legacy user_roles", () => {
    expect(route).toContain("const roleInsertRows = legacyUserRoleSchema");
    expect(route).toContain('.from("user_roles").insert(roleInsertRows)');
    expect(route).toContain('legacyUserRoleSchema\n          ? supabase.from("user_roles").select("id, role_id")');
  });

  it("keeps organization scope in user_access_assignments", () => {
    expect(route).toContain('.from("user_access_assignments").insert(accessRows)');
    expect(route).toContain('.from("user_access_assignments").delete().eq("user_id", id)');
  });
});
