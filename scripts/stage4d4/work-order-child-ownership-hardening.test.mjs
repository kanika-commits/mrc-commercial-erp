import { describe, expect, it } from "vitest";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202611280004_work_order_child_ownership_hardening.sql", "utf8");

describe("Work Order child ownership hardening contract", () => {
  it("requires the complete child-table foundation and fails closed on mismatched data", () => {
    expect(migration).toContain("work_order_changes");
    expect(migration).toContain("work_order_drive_folders");
    expect(migration).toContain("work_order_item_masters");
    expect(migration).toContain("work_order_items");
    expect(migration).toContain("mismatched or orphaned organization/work_order pair");
    expect(migration).toContain("mismatched or orphaned organization/item-master pair");
  });

  it("enforces composite organization ownership for every Work Order child", () => {
    for (const constraint of [
      "work_order_changes_work_order_org_fk",
      "work_order_drive_folders_work_order_org_fk",
      "work_order_items_work_order_org_fk",
      "work_order_items_item_master_org_fk",
    ]) expect(migration).toContain(constraint);
    expect(migration).toContain("references public.work_orders (id, organization_id)");
    expect(migration).toContain("references public.work_order_item_masters (id, organization_id)");
  });

  it("keeps child tables server-mediated and browser roles fail-closed", () => {
    expect(migration).toContain("alter table public.work_order_changes enable row level security");
    expect(migration).toContain("revoke all on table public.work_order_changes, public.work_order_drive_folders");
    expect(migration).toContain("from public, anon, authenticated");
    expect(migration).toContain("to service_role");
  });
});
