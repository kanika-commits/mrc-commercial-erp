import { describe, expect, it } from "vitest";
import fs from "node:fs";

const route = fs.readFileSync(new URL("../../app/api/admin/organizations/modules/route.ts", import.meta.url), "utf8");

describe("platform-wide organization module inventory", () => {
  it("is read-only, Platform Owner-only, and returns per-organization assignments", () => {
    expect(route).toContain("requirePlatformOwner(request)");
    expect(route).toContain('from("organization_modules").select("organization_id,module_code,enabled")');
    expect(route).toContain("assignmentsByOrganization");
    expect(route).not.toContain("upsert(");
    expect(route).not.toContain("role_permissions");
  });
});
