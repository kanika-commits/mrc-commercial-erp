import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildDisposableProcurementCleanupPlan } from "../../lib/disposableOrganizationTestLifecycle.ts";

const root = resolve(import.meta.dirname, "../..");
const migration = readFileSync(resolve(root, "supabase/migrations/202611300001_disposable_procurement_test_tracking.sql"), "utf8");
const executor = readFileSync(resolve(root, "lib/disposableProcurementCleanup.server.ts"), "utf8");
const storageWriters = [
  "app/api/procurement/requisitions/[id]/documents/route.ts",
  "app/api/procurement/purchase-orders/[id]/documents/route.ts",
  "app/api/procurement/goods-receipts/[id]/documents/route.ts",
  "app/api/procurement/purchase-orders/letterheads/route.ts",
  "app/api/procurement/purchase-orders/master-data/route.ts",
].map((file) => readFileSync(resolve(root, file), "utf8"));

const workflowTables = [
  "purchase_requisitions", "purchase_requisition_items", "purchase_requisition_events",
  "purchase_requisition_approval_steps", "purchase_requisition_line_approval_state",
  "purchase_requisition_line_approval_steps", "procurement_purchase_orders",
  "procurement_purchase_order_items", "procurement_purchase_order_events",
  "procurement_goods_receipts", "procurement_goods_receipt_items",
  "procurement_goods_receipt_events", "procurement_inventory_balances",
  "procurement_inventory_movements", "procurement_material_issues",
  "procurement_material_issue_items", "procurement_material_issue_events",
  "procurement_company_letterheads", "procurement_company_letterhead_versions", "procurement_address_contacts",
];

describe("disposable Procurement lifecycle contracts", () => {
  it("tracks every workflow parent and child through an after-insert trigger", () => {
    for (const table of workflowTables) expect(migration).toContain(`'${table}'`);
    expect(migration).toContain("after insert on public.%I");
    expect(migration).toContain("on conflict (run_id, table_name, record_id) do nothing");
    expect(migration).toContain("purchase_requisition_item_approved_makes");
    expect(migration).toContain("procurement_purchase_order_template_versions");
  });

  it("keeps tracking metadata server-only and preserves audit rows", () => {
    expect(migration).toContain("revoke all on public.disposable_procurement_test_records from public, anon, authenticated");
    expect(migration).toContain("grant all on public.disposable_procurement_test_records to service_role");
    expect(migration).toContain("revoke all on public.disposable_procurement_test_storage_objects from public, anon, authenticated");
    expect(executor).toContain("auditRetained: true");
  });

  it("requires the clone-only feature gate and exact disposable marker before cleanup", () => {
    expect(executor).toContain('SITEQUBE_DISPOSABLE_TESTS_ENABLED');
    expect(executor).toContain("SITEQUBE_TEST_");
    expect(executor).toContain("disposable_test_run_id");
    expect(executor).toContain("organizationShellRetained: true");
    expect(migration).toContain("cleanup_disposable_procurement_records");
    expect(migration).toContain("disposable_procurement_cleanup_authorized");
  });

  it("registers every supported Procurement storage writer server-side", () => {
    for (const source of storageWriters) expect(source).toContain("trackDisposableProcurementStorageObject");
    expect(executor).toContain("admin.storage.from(bucket).list(prefix");
    expect(executor).not.toContain('admin.from("storage.objects")');
    expect(executor).toContain("DISPOSABLE_STORAGE_BUCKETS");
  });

  it("refuses unsafe records and plans storage before child-first deletion", () => {
    const snapshot = {
      run: { runId: "run_ABC123", organizationId: "org-test", organizationCode: "SITEQUBE_TEST_PROC", status: "active" },
      records: [{ table: "purchase_requisitions", id: "req-1", organizationId: "org-test", runId: "run_ABC123", status: "draft" }],
      untrackedDependents: [], storageObjects: [{ bucket: "purchase-requisition-documents", key: "org-test/req-1/run_ABC123/file.pdf", organizationId: "org-test", runId: "run_ABC123" }], auditRecordIds: [], authUserId: "user-1",
    };
    const plan = buildDisposableProcurementCleanupPlan(snapshot);
    expect(plan[0]).toMatchObject({ kind: "storage_delete" });
    expect(plan.at(-1)).toMatchObject({ kind: "auth_user_delete" });
    expect(() => buildDisposableProcurementCleanupPlan({ ...snapshot, run: { ...snapshot.run, organizationCode: "NORMAL_ORG" }, records: [{ ...snapshot.records[0], status: "approved" }] })).toThrow(/disposable/);
    expect(() => buildDisposableProcurementCleanupPlan({ ...snapshot, untrackedDependents: [{ table: "procurement_purchase_orders", id: "po-1", organizationId: "org-test" }] })).toThrow(/untracked/);
    expect(() => buildDisposableProcurementCleanupPlan({ ...snapshot, run: { ...snapshot.run, organizationCode: "ABC" } })).toThrow(/disposable/);
  });

  it("allows completed states only inside the disposable-run planner", () => {
    const snapshot = {
      run: { runId: "run_FINAL", organizationId: "org-test", organizationCode: "SITEQUBE_TEST_PROC", status: "active" },
      records: [
        { table: "purchase_requisitions", id: "req-1", organizationId: "org-test", runId: "run_FINAL", status: "approved" },
        { table: "procurement_purchase_orders", id: "po-1", organizationId: "org-test", runId: "run_FINAL", status: "issued" },
        { table: "procurement_goods_receipts", id: "grn-1", organizationId: "org-test", runId: "run_FINAL", status: "finalized" },
        { table: "procurement_material_issues", id: "issue-1", organizationId: "org-test", runId: "run_FINAL", status: "finalized" },
      ],
      untrackedDependents: [], storageObjects: [], auditRecordIds: [], authUserId: "user-1",
    };
    expect(buildDisposableProcurementCleanupPlan(snapshot).filter((operation) => operation.kind === "record_delete")).toHaveLength(4);
  });
});
