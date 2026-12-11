import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../../supabase/migrations/202611290003_customer_catalog_compat.sql", import.meta.url), "utf8");

describe("customer catalog compatibility", () => {
  it("contains only existing customer routes and remains metadata-only", () => {
    for (const route of ["/reports", "/ra-bills", "/vendors", "/invoices", "/payments", "/settings/items", "/store/goods-receipts", "/store/inventory"]) {
      expect(migration).toContain(route);
    }
    expect(migration).toContain("on conflict (module_code) do update");
    const sql = migration.replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/organization_modules|role_permissions|user_permissions|\b(grant|revoke)\b/i);
  });

  it("does not seed internal or excluded HR entries", () => {
    expect(migration).not.toContain("hr_audit");
    expect(migration).not.toContain("hr_employee_document_import");
    expect(migration).not.toContain("labour_site_in");
    expect(migration).not.toContain("labour_engineer_daily");
  });
});
