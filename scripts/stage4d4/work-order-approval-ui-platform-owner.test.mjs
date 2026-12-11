import { describe, it, expect } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../../app/work-orders/[id]/page.tsx", import.meta.url), "utf8");

describe("tenant-bound Platform Owner Work Order approval UI", () => {
  it("renders approval access for a tenant-bound Platform Owner", () => {
    expect(source).toContain('access?.tenantContext?.scope === "organization"');
    expect(source).toContain('access?.roleCodes?.includes("platform_owner")');
    expect(source).toContain('can(permissions, "wo_approval", "approve")');
    expect(source).toContain("Approve Work Order");
  });

  it("uses the normal scoped approval route", () => {
    expect(source).toContain('body: JSON.stringify({ action: "approve" })');
    expect(source).toContain("/api/work-orders/${workOrderId}");
  });
});
