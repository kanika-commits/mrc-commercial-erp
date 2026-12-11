import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../../app/api/labour/_shared.ts", import.meta.url), "utf8");

describe("tenant Labour authorization", () => {
  it("requires the requested Labour module/action and rejects global wildcards", () => {
    expect(source).toContain("permission.module_code === moduleCode");
    expect(source).toContain("permission.action_code === actionCode");
    expect(source).not.toContain('permission.module_code === "*"');
    expect(source).not.toContain('permission.action_code === "*"');
  });
});
