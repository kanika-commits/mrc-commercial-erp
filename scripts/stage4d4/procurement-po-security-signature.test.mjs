import fs from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name) => fs.readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
const definition = read("202609060002_procurement_purchase_orders_non_rfq_create_rpcs.sql");
const security = read("20261129000497_procurement_po_security_signature_compat.sql");

describe("Procurement PO security signature compatibility", () => {
  it("matches the numbering RPC identity from the creator migration", () => {
    expect(definition).toMatch(/next_procurement_purchase_order_number\(\s*p_organization_id uuid,\s*p_company_id uuid,\s*p_po_date date/is);
    expect(security).toContain("next_procurement_purchase_order_number(uuid, uuid, date)");
    expect(security).not.toContain("next_procurement_purchase_order_number(uuid, date)");
  });

  it("keeps PO tables and RPCs server-only", () => {
    expect(security).toContain("enable row level security");
    expect(security).toContain("from public, anon, authenticated");
    expect(security).toContain("to service_role");
    expect(security).not.toMatch(/insert\s+into\s+public\.(organization_modules|role_permissions|user_permissions|erp_modules)/i);
  });
});
