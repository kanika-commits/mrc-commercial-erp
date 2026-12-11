import { describe, expect, it } from "vitest";
import { buildDisposableProcurementCleanupPlan, isPreservedGApprovedCreditRecord } from "../../lib/disposableOrganizationTestLifecycle.ts";

const base = () => ({
  run: { runId: "run_ABC123", organizationId: "org-test", organizationCode: "SITEQUBE_TEST_PROCUREMENT", status: "active" },
  records: [
    { table: "procurement_material_issue_items", id: "issue-item", organizationId: "org-test", runId: "run_ABC123", status: "draft" },
    { table: "procurement_material_issues", id: "issue", organizationId: "org-test", runId: "run_ABC123", status: "draft" },
    { table: "procurement_purchase_orders", id: "po", organizationId: "org-test", runId: "run_ABC123", status: "draft" },
    { table: "purchase_requisitions", id: "req", organizationId: "org-test", runId: "run_ABC123", status: "draft" },
    { table: "procurement_items", id: "item", organizationId: "org-test", runId: "run_ABC123", status: "active" },
    { table: "procurement_item_groups", id: "group", organizationId: "org-test", runId: "run_ABC123", status: "active" },
    { table: "procurement_item_types", id: "type", organizationId: "org-test", runId: "run_ABC123", status: "active" },
  ],
  untrackedDependents: [],
  storageObjects: [{ bucket: "procurement-documents", key: "org-test/run_ABC123/po.pdf", organizationId: "org-test", runId: "run_ABC123" }],
  auditRecordIds: ["audit-1"],
  authUserId: "auth-test",
});

describe("disposable Procurement cleanup contract", () => {
  it("plans storage, child-first records, and Auth cleanup while retaining audit rows", () => {
    const plan = buildDisposableProcurementCleanupPlan(base());
    expect(plan[0]).toMatchObject({ kind: "storage_delete" });
    expect(plan.findIndex((item) => item.kind === "record_delete" && item.table === "procurement_material_issue_items"))
      .toBeLessThan(plan.findIndex((item) => item.kind === "record_delete" && item.table === "procurement_material_issues"));
    expect(plan.findIndex((item) => item.kind === "record_delete" && item.table === "procurement_items"))
      .toBeLessThan(plan.findIndex((item) => item.kind === "record_delete" && item.table === "procurement_item_groups"));
    expect(plan.findIndex((item) => item.kind === "record_delete" && item.table === "procurement_items"))
      .toBeLessThan(plan.findIndex((item) => item.kind === "record_delete" && item.table === "procurement_item_types"));
    expect(plan.at(-1)).toEqual({ kind: "auth_user_delete", userId: "auth-test" });
    expect(plan.some((item) => item.kind === "record_delete" && item.table === "erp_audit_logs")).toBe(false);
  });

  it.each([
    ["normal organization", (snapshot) => { snapshot.run.organizationCode = "LOCALTEST"; }],
    ["mismatched run", (snapshot) => { snapshot.records[0].runId = "run_OTHER"; }],
    ["cross-organization record", (snapshot) => { snapshot.records[0].organizationId = "org-other"; }],
    ["untracked dependent", (snapshot) => { snapshot.untrackedDependents.push({ table: "procurement_goods_receipts", id: "orphan", organizationId: "org-test" }); }],
  ])("refuses cleanup for %s", (_label, mutate) => {
    const snapshot = base();
    mutate(snapshot);
    expect(() => buildDisposableProcurementCleanupPlan(snapshot)).toThrow(/cleanup refused/i);
  });

  it("preserves the protected invoice, its linked document, and storage object", () => {
    const snapshot = {
      ...base(),
      run: { runId: "run_RUNTIME_E2E_G_20261204_1045", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", organizationCode: "SITEQUBE_TEST_RUNTIME_G_20261201", status: "active" },
      authUserId: "auth-test",
      records: [
        { table: "invoices", id: "1ef78f2c-84f3-4b90-bf64-bd2564f32c0a", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_PAIR_20261202", status: "Submitted" },
        { table: "invoice_documents", id: "canary-doc", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_PAIR_20261202", parentTable: "invoices", parentId: "1ef78f2c-84f3-4b90-bf64-bd2564f32c0a" },
      ],
      storageObjects: [
        { bucket: "invoice-documents", key: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145/pending/1ef78f2c-84f3-4b90-bf64-bd2564f32c0a/canary.pdf", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_PAIR_20261202" },
      ],
      preservedStorageObjects: [
        { bucket: "invoice-documents", key: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145/pending/1ef78f2c-84f3-4b90-bf64-bd2564f32c0a/canary.pdf", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_PAIR_20261202" },
      ],
    };
    const plan = buildDisposableProcurementCleanupPlan(snapshot);
    expect(plan.some((item) => item.kind === "record_delete" && item.id === "1ef78f2c-84f3-4b90-bf64-bd2564f32c0a")).toBe(false);
    expect(plan.some((item) => item.kind === "record_delete" && item.id === "canary-doc")).toBe(false);
    expect(plan.some((item) => item.kind === "storage_delete" && item.key.endsWith("canary.pdf"))).toBe(false);
  });

  it("preserves only the exact active Runtime G submitted invoice and its document", () => {
    const snapshot = {
      ...base(),
      run: { runId: "run_RUNTIME_E2E_G_20261204_1045", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", organizationCode: "SITEQUBE_TEST_RUNTIME_G_20261201", status: "active" },
      records: [
        { table: "invoices", id: "3e0523f3-0588-4da5-b56b-de7a48e7ff24", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_E2E_G_20261204_1045", status: "Submitted" },
        { table: "invoice_documents", id: "runtime-g-doc", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_E2E_G_20261204_1045", parentTable: "invoices", parentId: "3e0523f3-0588-4da5-b56b-de7a48e7ff24" },
      ],
      storageObjects: [{ bucket: "invoice-documents", key: "g/run/3e0523f3-0588-4da5-b56b-de7a48e7ff24/invoice.pdf", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_E2E_G_20261204_1045" }],
      preservedStorageObjects: [{ bucket: "invoice-documents", key: "g/run/3e0523f3-0588-4da5-b56b-de7a48e7ff24/invoice.pdf", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_E2E_G_20261204_1045" }],
    };
    const plan = buildDisposableProcurementCleanupPlan(snapshot);
    expect(plan.some((item) => item.kind === "record_delete" && ["3e0523f3-0588-4da5-b56b-de7a48e7ff24", "runtime-g-doc"].includes(item.id))).toBe(false);
    expect(plan.some((item) => item.kind === "storage_delete" && item.key.includes("3e0523f3-0588-4da5-b56b-de7a48e7ff24"))).toBe(false);
  });

  it("still fails closed for another submitted invoice", () => {
    const snapshot = { ...base(), untrackedDependents: [{ table: "invoices", id: "other-submitted-invoice", organizationId: "org-test" }] };
    expect(() => buildDisposableProcurementCleanupPlan(snapshot)).toThrow(/cleanup refused/i);
  });

  it("always preserves G control-plane assignments and Auth user even when tagged to the active run", () => {
    const snapshot = {
      ...base(),
      run: { runId: "run_RUNTIME_PAIR_20261202", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", organizationCode: "SITEQUBE_TEST_RUNTIME_G_20261201", status: "active" },
      authUserId: "5a23e835-170e-457c-bdf8-d4d96f35ef7e",
      records: [{ table: "organization_modules", id: "module-baseline", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_PAIR_20261202" }],
      storageObjects: [],
    };
    const plan = buildDisposableProcurementCleanupPlan(snapshot);
    expect(plan.some((item) => item.kind === "record_delete" && item.table === "organization_modules")).toBe(false);
    expect(plan.some((item) => item.kind === "auth_user_delete")).toBe(false);
  });

  it("preserves the pre-existing approved G Purchase Order and tracked children", () => {
    const snapshot = {
      ...base(),
      run: { runId: "run_RUNTIME_E2E_G_20261204_1045", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", organizationCode: "SITEQUBE_TEST_RUNTIME_G_20261201", status: "active" },
      records: [
        { table: "procurement_purchase_orders", id: "286d8947-72e5-4520-b398-cdc31cc10061", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_E2E_G_20261204_1045", status: "approved" },
        { table: "procurement_purchase_order_items", id: "protected-item", organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", runId: "run_RUNTIME_E2E_G_20261204_1045", status: null, protected: true },
      ],
      storageObjects: [],
    };
    const plan = buildDisposableProcurementCleanupPlan(snapshot);
    expect(plan.some((item) => item.kind === "record_delete" && ["286d8947-72e5-4520-b398-cdc31cc10061", "protected-item"].includes(item.id))).toBe(false);
  });

  it("preserves only the exact approved G credit note and matching audit row", () => {
    expect(isPreservedGApprovedCreditRecord({ organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", table: "credit_notes", id: "75baffc5-de35-4b21-87bb-d08d22e33849" })).toBe(true);
    expect(isPreservedGApprovedCreditRecord({ organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", table: "credit_note_audit", id: "eb196c5b-5665-42b6-9cb8-1ba940d14c09" })).toBe(true);
    expect(isPreservedGApprovedCreditRecord({ organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", table: "credit_notes", id: "other-credit-note" })).toBe(false);
    expect(isPreservedGApprovedCreditRecord({ organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", table: "credit_note_audit", id: "other-audit" })).toBe(false);
  });

  it("preserves only the exact Runtime G E2E credit note and matching audit row", () => {
    expect(isPreservedGApprovedCreditRecord({ organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", table: "credit_notes", id: "5e13913b-2bf6-468b-a926-cc698eb8d5c1" })).toBe(true);
    expect(isPreservedGApprovedCreditRecord({ organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", table: "credit_note_audit", id: "58dd93de-aff2-4e92-a5cf-894000f032fc" })).toBe(true);
    expect(isPreservedGApprovedCreditRecord({ organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", table: "credit_notes", id: "other-credit-note" })).toBe(false);
    expect(isPreservedGApprovedCreditRecord({ organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", table: "credit_note_audit", id: "other-audit" })).toBe(false);
  });

  it("still fails closed on another untracked credit note or audit row", () => {
    const snapshot = { ...base(), untrackedDependents: [
      { table: "credit_notes", id: "other-credit-note", organizationId: "org-test" },
      { table: "credit_note_audit", id: "other-audit", organizationId: "org-test" },
    ] };
    expect(() => buildDisposableProcurementCleanupPlan(snapshot)).toThrow(/cleanup refused/i);
  });

  it("does not delete a tracked storage object that is already absent", () => {
    const snapshot = { ...base(), storageObjects: [], danglingStorageDiagnostics: [{ bucket: "[redacted]", objectId: null, createdAt: null, trackerRun: "run_ABC123" }] };
    const plan = buildDisposableProcurementCleanupPlan(snapshot);
    expect(plan.some((item) => item.kind === "storage_delete")).toBe(false);
  });

  it("handles a present tracked storage object normally", () => {
    const plan = buildDisposableProcurementCleanupPlan(base());
    expect(plan).toContainEqual({ kind: "storage_delete", bucket: "procurement-documents", key: "org-test/run_ABC123/po.pdf" });
  });

  it("still fails closed for a visible untracked storage object", () => {
    const snapshot = { ...base(), untrackedDependents: [{ table: "storage.objects", id: "redacted-visible-object", organizationId: "org-test" }] };
    expect(() => buildDisposableProcurementCleanupPlan(snapshot)).toThrow(/cleanup refused/i);
  });
});
