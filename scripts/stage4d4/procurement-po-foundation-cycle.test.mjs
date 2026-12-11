import fs from "node:fs";
import { describe, expect, it } from "vitest";

const read = (name) => fs.readFileSync(new URL(`../../supabase/migrations/${name}`, import.meta.url), "utf8");
const compat = read("2026112900048_procurement_po_foundation_compat.sql");

describe("Procurement PO foundation compatibility migration", () => {
  it("breaks the template/PO circular dependency in one transaction", () => {
    expect(compat).toContain("begin;");
    expect(compat).toContain("create table if not exists public.procurement_purchase_order_templates");
    expect(compat).toContain("create table if not exists public.procurement_purchase_order_template_versions");
    expect(compat.indexOf("procurement_purchase_order_template_versions")
      < compat.indexOf("create table if not exists public.procurement_purchase_orders"))
      .toBe(true);
    expect(compat).toContain("template_id uuid references public.procurement_purchase_order_templates");
    expect(compat).toContain("template_version_id uuid references public.procurement_purchase_order_template_versions");
    expect(compat).toContain("commit;");
  });

  it("is idempotent and does not seed tenant assignments or permissions", () => {
    expect(compat).not.toMatch(/insert\s+into\s+public\.(organization_modules|role_permissions|user_permissions)/i);
    expect(compat).not.toMatch(/organization_id\s+is\s+null/i);
    expect(compat).toContain("on conflict (id) do update set public = false");
    expect(compat).toContain("revoke all on table");
    expect(compat).toContain("from public, anon, authenticated");
    expect(compat).toContain("to service_role");
  });
});
