import fs from "node:fs";
import { describe, expect, it } from "vitest";

const migration = fs.readFileSync(new URL("../../supabase/migrations/202611290005_procurement_child_ownership_hardening.sql", import.meta.url), "utf8");

describe("Procurement ownership hardening contract", () => {
  it("requires the existing procurement foundation and uses composite tenant keys", () => {
    expect(migration).toContain("Procurement ownership hardening requires public.% to exist first.");
    expect(migration).toContain("procurement_items_id_org_uidx");
    expect(migration).toContain("purchase_requisitions_id_org_uidx");
    expect(migration).toContain("procurement_purchase_orders_id_org_uidx");
    expect(migration).toContain("not valid;");
  });

  it("protects requisition, PO, GRN, inventory, and material-issue children", () => {
    for (const name of [
      "purchase_requisition_items_requisition_org_fk",
      "purchase_requisition_line_state_requisition_org_fk",
      "procurement_po_items_purchase_order_org_fk",
      "procurement_grn_items_grn_org_fk",
      "procurement_inventory_movements_balance_org_fk",
      "procurement_material_issue_items_issue_org_fk",
    ]) expect(migration).toContain(name);
  });

  it("keeps browser roles out and grants only the server role", () => {
    expect(migration).toContain("enable row level security");
    expect(migration).toContain("grant all on public.purchase_requisition_items to service_role");
    expect(migration).not.toMatch(/grant\s+all\s+on\s+public\.[^;]+\s+to\s+(public|anon|authenticated)/i);
    expect(migration).not.toMatch(/insert\s+into\s+public\.(erp_modules|role_permissions|user_permissions|organization_modules)/i);
  });
});
