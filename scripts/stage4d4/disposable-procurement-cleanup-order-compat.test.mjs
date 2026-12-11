import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const migration = readFileSync(resolve(root, "supabase/migrations/202612010003_disposable_procurement_cleanup_order_compat.sql"), "utf8");

describe("disposable Procurement cleanup order compatibility", () => {
  it("replaces the cleanup RPC transactionally and deletes items before referenced masters", () => {
    expect(migration).toMatch(/begin;[\s\S]+create or replace function public\.cleanup_disposable_procurement_records[\s\S]+commit;/i);
    expect(migration.indexOf("delete from public.procurement_items")).toBeLessThan(migration.indexOf("delete from public.procurement_item_groups"));
    expect(migration.indexOf("delete from public.procurement_items")).toBeLessThan(migration.indexOf("delete from public.procurement_item_types"));
    expect(migration).toContain("delete from public.disposable_procurement_test_records where organization_id = p_organization_id and run_id = p_run_id");
  });

  it("retains the exact disposable marker, tenant/run predicates, and service-role-only execution", () => {
    expect(migration).toContain("o.is_disposable_test and o.disposable_test_run_id = p_run_id");
    expect(migration).toContain("t.organization_id = p_organization_id");
    expect(migration).toContain("revoke all on function public.cleanup_disposable_procurement_records(uuid, text) from public, anon, authenticated");
    expect(migration).toContain("grant execute on function public.cleanup_disposable_procurement_records(uuid, text) to service_role");
    expect(migration).not.toMatch(/erp_audit_logs/i);
  });
});
