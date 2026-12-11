import fs from "node:fs";
import { describe, expect, it } from "vitest";

const migration = fs.readFileSync(new URL("../../supabase/migrations/20261129000495_procurement_child_write_ownership_guards.sql", import.meta.url), "utf8");

describe("Procurement child write ownership guards", () => {
  it("covers every child table hardened by 202611290005", () => {
    for (const table of [
      "purchase_requisition_items",
      "purchase_requisition_events",
      "purchase_requisition_approval_steps",
      "purchase_requisition_line_approval_state",
      "purchase_requisition_line_approval_steps",
      "procurement_purchase_order_items",
      "procurement_purchase_order_events",
      "procurement_goods_receipt_items",
      "procurement_goods_receipt_events",
      "procurement_inventory_movements",
      "procurement_material_issue_items",
      "procurement_material_issue_events",
    ]) expect(migration).toContain(`('${table}',`);
  });

  it("derives ownership from the parent and rejects mismatches", () => {
    expect(migration).toContain("new.organization_id <> parent_organization_id");
    expect(migration).toContain("new.organization_id := parent_organization_id");
    expect(migration).toContain("security definer");
    expect(migration).toContain("set search_path = public");
  });

  it("does not seed catalog, assignments, or browser permissions", () => {
    expect(migration).not.toMatch(/insert\s+into\s+public\.(erp_modules|role_permissions|user_permissions|organization_modules)/i);
    expect(migration).toContain("from public, anon, authenticated");
    expect(migration).toContain("to service_role");
  });
});
