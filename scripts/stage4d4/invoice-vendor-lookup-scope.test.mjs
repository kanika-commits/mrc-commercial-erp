import { describe, expect, it } from "vitest";
import fs from "node:fs";

const route = fs.readFileSync("app/api/work-orders/vendors/route.ts", "utf8");

describe("invoice Work Order vendor lookup scope", () => {
  it("keeps links, vendors, and contacts in the authenticated tenant", () => {
    expect(route).toContain('.from("work_order_vendors")');
    expect(route).toContain('.from("vendors")');
    expect(route).toContain('.from("vendor_contacts")');
    expect(route.match(/\.eq\("organization_id", tenant\.organizationId\)/g)?.length).toBeGreaterThanOrEqual(3);
  });
});
