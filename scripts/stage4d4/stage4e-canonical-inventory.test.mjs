import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("Stage 4E canonical inventory", () => {
  it("contains exactly 44 parent modules and folds child workflows", async () => {
    const matrix = fs.readFileSync("docs/stage4e-workflow-matrix.md", "utf8");
    const rows = [...matrix.matchAll(/^\| ([^|]+) \|/gm)]
      .map((match) => match[1].trim())
      .filter((name) => name !== "Module");

    expect(rows).toHaveLength(44);
    expect(new Set(rows).size).toBe(44);
    expect(rows).not.toContain("Work Order Approval");
    expect(rows).not.toContain("Indent Approval Configuration");
    expect(rows).toContain("Work Orders");
    expect(rows).toContain("Indent Approval");
  });
});
