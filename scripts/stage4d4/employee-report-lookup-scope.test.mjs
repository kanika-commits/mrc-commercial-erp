import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../../app/api/reports/employees/route.ts", import.meta.url), "utf8");

describe("Employee report related lookup isolation", () => {
  it("applies the verified organization to every service-role lookup", () => {
    expect(source).toContain("const scopedLookup = (table: string, select: string, idsToLoad: readonly unknown[]) =>");
    expect(source).toContain('if (organizationId) lookup = lookup.eq("organization_id", organizationId);');
    expect(source).toContain('scopedLookup("companies"');
    expect(source).toContain('scopedLookup("sites"');
    expect(source).toContain('scopedLookup("hr_departments"');
    expect(source).toContain('scopedLookup("hr_designations"');
    expect(source).toContain('scopedLookup("hr_employees"');
  });
});
