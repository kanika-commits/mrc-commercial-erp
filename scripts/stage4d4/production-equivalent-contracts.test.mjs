import { describe, expect, it } from "vitest";

describe("clone equivalents for MRC Production additions", () => {
  it("keeps Goods Receipt classification deterministic", async () => {
    const { classifyGoodsReceiptStatus } = await import("../../lib/procurement/goodsReceiptStatus.ts");
    expect(classifyGoodsReceiptStatus([{ quantity: 2, remaining_quantity: 0, received_to_date: 2 }])).toBe("fully_received");
    expect(classifyGoodsReceiptStatus([{ quantity: 2, remaining_quantity: 1, received_to_date: 1 }])).toBe("partially_received");
    expect(classifyGoodsReceiptStatus([{ quantity: 2, remaining_quantity: 2, received_to_date: 0 }], 1)).toBe("receipt_in_progress");
  });

  it("does not expose cross-tenant admin connections", async () => {
    const calls = [];
    const admin = {
      from(table) {
        return {
          select() {
            const scoped = (ids) => Promise.resolve({ data: [{ id: `${table}-a`, organization_id: ids[0], name: "Synthetic" }], error: null });
            return {
              in(_column, ids) { return scoped(ids); },
              eq(_column, value) {
                calls.push({ table, value });
                return { in(_column, ids) { return Promise.resolve({ data: [{ id: `${table}-a`, organization_id: ids[0] }], error: null }); } };
              },
            };
          },
        };
      },
    };
    const { loadUserConnections } = await import("../../app/api/admin/users/_connections.ts");
    const result = await loadUserConnections(admin, "user-a", ["org-a"]);
    expect(result.connections.every(({ row }) => row.organization_id === "org-a")).toBe(true);
    expect(calls.every(({ table }) => table !== "profiles")).toBe(true);
  });

  it("mounts the quotation control with the current requisition id", async () => {
    const source = await (await import("node:fs/promises")).readFile("components/procurement/RequisitionActivityPanel.tsx", "utf8");
    expect(source).toContain("VendorQuotationButton");
    expect(source).toContain("id={requisitionId}");
  });
});
