import { describe, expect, it } from "vitest";
import { formatIstTimestamp } from "../../lib/dateTime.ts";

describe("frontend date display", () => {
  it("uses DD-MMM-YYYY for shared date and timestamp output", () => {
    expect(formatIstTimestamp("2026-12-09T10:30:00Z")).toMatch(/^09-Dec-2026 /);
  });
});
