import { describe, expect, it } from "vitest";
import fs from "node:fs";

const root = new URL("../..", import.meta.url);
const createRoute = fs.readFileSync(new URL("app/api/labour/trades/route.ts", root), "utf8");
const updateDeleteRoute = fs.readFileSync(new URL("app/api/labour/trades/[id]/route.ts", root), "utf8");

describe("Labour Categories disposable tracking", () => {
  it("tracks successful category creation against the active marker", () => {
    expect(createRoute).toContain("trackHrLabourRecordIfActive");
    expect(createRoute).toMatch(/trackHrLabourRecordIfActive\(access\.admin, organizationId, "labour_trades", data\.id\)/);
    expect(createRoute).toContain("Disposable run tracking could not be proven");
    expect(createRoute).toContain('eq("table_name", "labour_trades")');
  });

  it("keeps category mutation tenant-scoped and refuses referenced deletes", () => {
    expect(updateDeleteRoute).toContain('eq("organization_id", current.organization_id)');
    expect(updateDeleteRoute).toContain("countReferences");
    expect(updateDeleteRoute).toContain('status: "deleted"');
  });
});
