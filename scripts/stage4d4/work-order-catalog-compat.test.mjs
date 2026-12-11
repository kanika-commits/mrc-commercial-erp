import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync(new URL("../../supabase/migrations/202611290001_work_order_catalog_compat.sql", import.meta.url), "utf8");

describe("Work Order catalog compatibility migration", () => {
  it("seeds only the source-backed active Work Order routes idempotently", () => {
    expect(migration).toContain("on conflict (module_code) do update");
    expect(migration).toContain("('purchase', 'work_orders', 'Work Orders', '/work-orders', 1, 'active')");
    expect(migration).toContain("('purchase', 'wo_approval', 'Work Order Approvals', '/approvals/work-orders', 2, 'active')");
    const sql = migration.replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/organization_modules|role_permissions|user_permissions/);
    expect(sql).not.toMatch(/\b(grant|revoke)\b/i);
  });
});
