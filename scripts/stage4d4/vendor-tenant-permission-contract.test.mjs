import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../../lib/serverVendorAccess.ts", import.meta.url), "utf8");

describe("tenant Vendor authorization", () => {
  it("requires the explicit vendors action and never treats a wildcard as tenant access", () => {
    expect(source).toContain('permission.module_code === "vendors"');
    expect(source).toContain("permission.action_code === actionCode");
    expect(source).not.toContain('permission.module_code === "*"');
    expect(source).not.toContain('permission.action_code === "*"');
  });
});
