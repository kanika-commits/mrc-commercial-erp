import { describe, expect, it } from "vitest";
import { monthStart } from "../../lib/hr/attendance.ts";

describe("attendance month filters", () => {
  it("normalizes YYYY-MM before it reaches date columns", () => {
    expect(monthStart("2026-12")).toBe("2026-12-01");
    expect(monthStart("2026-12-15")).toBe("2026-12-01");
  });

  it("rejects malformed month values", () => {
    expect(monthStart("2026-13")).toBeNull();
    expect(monthStart("2026")).toBeNull();
  });
});
