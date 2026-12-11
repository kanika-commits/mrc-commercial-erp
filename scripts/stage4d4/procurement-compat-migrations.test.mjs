import fs from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name) => fs.readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
const phase1 = read("202611280010_procurement_phase1_compat.sql");
const approval = read("202611280011_procurement_indent_approval_compat.sql");
const store = read("202611280012_store_security_compat.sql");
const vendorChild = read("202611270006_vendor_child_schema.sql");
const poMaster = read("202608190002_procurement_po_master_data.sql");
const poStandardIndent = read("202612070001_procurement_po_standard_indent_compat.sql");
const poPurpose = read("202612070002_procurement_po_purpose_compat.sql");

describe("Procurement compatibility migration contracts", () => {
  it("preserves required foundations without global catalog or permission seeds", () => {
    for (const source of [phase1, approval, store]) {
      expect(source).not.toMatch(/insert\s+into\s+public\.(role_permissions|organization_modules)/i);
      expect(source).not.toMatch(/from\s+public\.roles\s+r[\s\S]*role_code\s+in\s*\(/i);
    }
    expect(phase1).toContain("create table if not exists public.procurement_items");
    expect(phase1).toContain("next_procurement_item_code");
    expect(approval).toContain("purchase_requisition_approval_configurations");
    expect(store).toContain("procurement-rfq-quotation-documents");
  });

  it("keeps browser roles denied and service-role paths explicit", () => {
    for (const source of [phase1, approval, store]) {
      expect(source).toContain("enable row level security");
      expect(source).toContain("from public, anon, authenticated");
      expect(source).toContain("to service_role");
    }
  });

  it("keeps the ownership hardening migration last", () => {
    const hardening = read("202611290005_procurement_child_ownership_hardening.sql");
    expect(hardening).toContain("Procurement ownership hardening requires public.% to exist first.");
    expect(hardening).toContain("purchase_requisition_items_requisition_org_fk");
  });

  it("requires the vendor child foundation before PO master-data indexes and RPCs", () => {
    expect(vendorChild).toContain("create table if not exists public.vendor_gstins");
    expect(vendorChild).toContain("vendor_gstins_vendor_organization_fk");
    expect(poMaster).toContain("on public.vendor_gstins(organization_id");
    expect(poMaster).toContain("insert into public.vendor_gstins");
  });

  it("allows both supported requisition flows without weakening ownership", () => {
    expect(poStandardIndent).toContain("create_procurement_purchase_order_draft_atomic");
    expect(poStandardIndent).toContain("r.procurement_flow in (''standard'', ''billing_engineer'')");
    expect(poStandardIndent).toContain("Purchase Order draft RPC is missing.");
    expect(poStandardIndent).not.toMatch(/drop\s+policy|disable\s+row\s+level\s+security/i);
  });

  it("restores the PO purpose schema contract idempotently", () => {
    expect(poPurpose).toContain("alter table public.procurement_purchase_orders");
    expect(poPurpose).toContain("add column if not exists purpose text not null default 'General Purchase'");
  });
});
