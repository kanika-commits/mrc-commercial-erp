export type DisposableTestRun = {
  runId: string;
  organizationId: string;
  organizationCode: string;
  status: "active" | "cleaning" | "cleaned";
};

export type TrackedTestRecord = {
  table: string;
  id: string;
  organizationId: string;
  runId: string;
  status?: string | null;
  parentTable?: string | null;
  parentId?: string | null;
  protected?: boolean;
};

export type DisposableCleanupSnapshot = {
  run: DisposableTestRun;
  records: TrackedTestRecord[];
  untrackedDependents: Array<{ table: string; id: string; organizationId: string }>;
  flaggedStorageDiagnostics?: Array<{ bucket: "[redacted]"; objectId: string | null; createdAt: string | null; exactTrackerMatch: boolean }>;
  danglingStorageDiagnostics?: Array<{ bucket: "[redacted]"; objectId: null; createdAt: null; trackerRun: string }>;
  storageObjects: Array<{ bucket: string; key: string; organizationId: string; runId: string }>;
  auditRecordIds: string[];
  authUserId: string;
  preservedRecords: TrackedTestRecord[];
  preservedStorageObjects?: Array<{ bucket: string; key: string; organizationId: string; runId: string }>;
  exclusionProof?: {
    preExistingExcluded: boolean;
    foreignOrganizationExcluded: boolean;
    scope: string;
  };
  preservedControlPlane?: Array<{ kind: "auth_user" | "organization_module"; id: string; reason: string }>;
};

export const PRESERVED_G_SUBMITTED_INVOICE = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  runId: "run_RUNTIME_PAIR_20261202",
  table: "invoices",
  id: "1ef78f2c-84f3-4b90-bf64-bd2564f32c0a",
} as const;

export const PRESERVED_G_RUNTIME_E2E_INVOICE = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  runId: "run_RUNTIME_E2E_G_20261204_1045",
  table: "invoices",
  id: "3e0523f3-0588-4da5-b56b-de7a48e7ff24",
} as const;

export const PRESERVED_G_CONTROL_PLANE = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  authUserId: "5a23e835-170e-457c-bdf8-d4d96f35ef7e",
} as const;

// This approved PO predates the synthetic Purchase Queue workflow. It may be
// present in a legacy exact-run manifest, but must never be disposable.
export const PRESERVED_G_APPROVED_PURCHASE_ORDER = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  id: "286d8947-72e5-4520-b398-cdc31cc10061",
} as const;

export const PRESERVED_G_APPROVED_CREDIT_NOTE = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  id: "75baffc5-de35-4b21-87bb-d08d22e33849",
  auditId: "eb196c5b-5665-42b6-9cb8-1ba940d14c09",
} as const;

export const PRESERVED_G_RUNTIME_E2E_CREDIT_NOTE = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  runId: "run_RUNTIME_E2E_G_20261204_1045",
  id: "5e13913b-2bf6-468b-a926-cc698eb8d5c1",
  auditId: "58dd93de-aff2-4e92-a5cf-894000f032fc",
} as const;

export const PRESERVED_G_RUNTIME_E2E_PAYMENT = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  runId: "run_RUNTIME_E2E_G_20261204_1045",
  table: "payments",
  id: "e4b9e78f-5e85-4216-868e-8b34f7b76b22",
} as const;

export function isPreservedGSubmittedInvoice(record: Pick<TrackedTestRecord, "organizationId" | "runId" | "table" | "id">) {
  return [PRESERVED_G_SUBMITTED_INVOICE, PRESERVED_G_RUNTIME_E2E_INVOICE].some((invoice) => record.organizationId === invoice.organizationId && record.table === invoice.table && record.id === invoice.id);
}

export function isPreservedGInvoiceChild(record: Pick<TrackedTestRecord, "organizationId" | "runId" | "table" | "id" | "parentTable" | "parentId">) {
  return record.organizationId === PRESERVED_G_SUBMITTED_INVOICE.organizationId
    && record.table === "invoice_documents"
    && record.parentTable === "invoices"
    && [PRESERVED_G_SUBMITTED_INVOICE.id, PRESERVED_G_RUNTIME_E2E_INVOICE.id].some((id) => id === record.parentId);
}

export function isPreservedGInvoiceStorageObject(object: { organizationId: string; bucket: string; key: string }) {
  return object.organizationId === PRESERVED_G_SUBMITTED_INVOICE.organizationId
    && object.bucket === "invoice-documents"
    && [PRESERVED_G_SUBMITTED_INVOICE.id, PRESERVED_G_RUNTIME_E2E_INVOICE.id].some((id) => object.key.includes(`/${id}/`));
}

export function isPreservedGControlPlaneRecord(record: Pick<TrackedTestRecord, "organizationId" | "table" | "id">) {
  return record.organizationId === PRESERVED_G_CONTROL_PLANE.organizationId && record.table === "organization_modules";
}

export function isPreservedGPurchaseRecord(record: Pick<TrackedTestRecord, "organizationId" | "table" | "id" | "protected">) {
  return record.protected === true
    || (record.organizationId === PRESERVED_G_APPROVED_PURCHASE_ORDER.organizationId
      && record.table === "procurement_purchase_orders"
      && record.id === PRESERVED_G_APPROVED_PURCHASE_ORDER.id);
}

export function isPreservedGApprovedCreditRecord(record: Pick<TrackedTestRecord, "organizationId" | "table" | "id">) {
  return [PRESERVED_G_APPROVED_CREDIT_NOTE, PRESERVED_G_RUNTIME_E2E_CREDIT_NOTE].some((note) => record.organizationId === note.organizationId
    && ((record.table === "credit_notes" && record.id === note.id)
      || (record.table === "credit_note_audit" && record.id === note.auditId)));
}

export function isPreservedGRuntimeE2EPayment(record: Pick<TrackedTestRecord, "organizationId" | "table" | "id">) {
  return record.organizationId === PRESERVED_G_RUNTIME_E2E_PAYMENT.organizationId && record.table === "payments" && record.id === PRESERVED_G_RUNTIME_E2E_PAYMENT.id;
}

export function isPreservedGRuntimeE2EPaymentChild(record: Pick<TrackedTestRecord, "organizationId" | "table" | "id" | "parentTable" | "parentId">) {
  return record.organizationId === PRESERVED_G_RUNTIME_E2E_PAYMENT.organizationId && record.table === "payment_documents" && record.parentTable === "payments" && record.parentId === PRESERVED_G_RUNTIME_E2E_PAYMENT.id;
}

export function isPreservedGRuntimeE2EPaymentStorageObject(object: { organizationId: string; bucket: string; key: string }) {
  return object.organizationId === PRESERVED_G_RUNTIME_E2E_PAYMENT.organizationId && object.bucket === "payment-documents" && object.key.includes(`/${PRESERVED_G_RUNTIME_E2E_PAYMENT.id}/`);
}

export type DisposableCleanupOperation =
  | { kind: "storage_delete"; bucket: string; key: string }
  | { kind: "record_delete"; table: string; id: string }
  | { kind: "auth_user_delete"; userId: string };

// Child-first order mirrors the restrictive Procurement foreign keys. This is
// a plan only; execution belongs to a server-only harness after a reviewed
// run-tracking schema exists.
export const PROCUREMENT_CLEANUP_ORDER = [
  "organization_modules",
  // Finance/RA records are cleaned by the finance RPC after these manifests
  // pass the same exact-run boundary. Children must remain before parents in
  // this plan so a dry-run cannot silently omit a dependent row.
  "payment_documents",
  "invoice_documents",
  "debit_note_rejections",
  "debit_note_documents",
  "ra_bill_rejections",
  "ra_bill_documents",
  "payments",
  "invoices",
  "debit_notes",
  "ra_bills",
  "credit_note_documents",
  "credit_note_rejections",
  "credit_note_audit",
  "credit_notes",
  "procurement_material_issue_events",
  "procurement_material_issue_items",
  "procurement_material_issues",
  "procurement_inventory_movements",
  "procurement_inventory_balances",
  "procurement_goods_receipt_documents",
  "procurement_goods_receipt_verified_values",
  "procurement_goods_receipt_events",
  "procurement_goods_receipt_items",
  "procurement_goods_receipts",
  "procurement_purchase_order_documents",
  "procurement_purchase_order_events",
  "procurement_purchase_order_items",
  "procurement_purchase_orders",
  "procurement_purchase_order_template_versions",
  "procurement_purchase_order_templates",
  "procurement_company_letterhead_versions",
  "procurement_company_letterheads",
  "procurement_address_contacts",
  "purchase_requisition_item_approved_makes",
  "purchase_requisition_approval_steps",
  "purchase_requisition_line_approval_steps",
  "purchase_requisition_line_approval_state",
  "purchase_requisition_approval_configuration_events",
  "purchase_requisition_approval_layers",
  "purchase_requisition_approval_configurations",
  "purchase_requisition_activity_events",
  "purchase_requisition_documents",
  "purchase_requisition_events",
  "purchase_requisition_items",
  "purchase_requisitions",
  "procurement_site_item_approved_makes",
  "procurement_items",
  "procurement_item_groups",
  "procurement_item_types",
  "procurement_uoms",
] as const;

// Completed states are deletable only after the caller has passed the
// disposable marker/run checks below. These are never accepted for a normal
// organization because this planner is not used by ordinary deletion paths.
const SAFE_DISPOSABLE_STATUSES = new Set([
  "draft", "pending_approval", "rejected", "sent_back", "deleted",
  "approved", "issued", "finalized", "active", "inactive", "superseded",
]);

function fail(message: string): never {
  throw new Error(`Disposable test cleanup refused: ${message}`);
}

export function buildDisposableProcurementCleanupPlan(
  snapshot: DisposableCleanupSnapshot,
): DisposableCleanupOperation[] {
  const { run } = snapshot;
  if (!run.runId || !run.organizationId || run.status !== "active") fail("run is missing, inactive, or already cleaned");
  if (!/^SITEQUBE_TEST_[A-Z0-9_-]+$/.test(run.organizationCode)) fail("organization is not explicitly marked disposable");
  if (!/^run_[A-Z0-9_-]+$/.test(run.runId)) fail("run ID is not in the required format");
  if (!snapshot.authUserId) fail("provisioning Auth user is not recorded");
  if (snapshot.untrackedDependents.length) fail("untracked dependent records exist");

  const allowedIds = new Set(snapshot.records.map((record) => `${record.table}:${record.id}`));
  for (const record of snapshot.records) {
    if (record.organizationId !== run.organizationId) fail(`${record.table}/${record.id} is outside the disposable organization`);
    if (isPreservedGSubmittedInvoice(record) || isPreservedGInvoiceChild(record) || isPreservedGControlPlaneRecord(record) || isPreservedGPurchaseRecord(record) || isPreservedGApprovedCreditRecord(record) || isPreservedGRuntimeE2EPayment(record) || isPreservedGRuntimeE2EPaymentChild(record)) continue;
    if (record.runId !== run.runId) fail(`${record.table}/${record.id} has a mismatched run ID`);
    const normalizedStatus = String(record.status || "").trim().toLowerCase();
    if (normalizedStatus && !SAFE_DISPOSABLE_STATUSES.has(normalizedStatus)) fail(`${record.table}/${record.id} has unsafe status ${record.status}`);
    if (!PROCUREMENT_CLEANUP_ORDER.includes(record.table as typeof PROCUREMENT_CLEANUP_ORDER[number])) fail(`${record.table}/${record.id} is not an approved Procurement table`);
  }
  for (const object of snapshot.storageObjects) {
    if (isPreservedGInvoiceStorageObject(object) || isPreservedGRuntimeE2EPaymentStorageObject(object)) continue;
    if (object.organizationId !== run.organizationId || object.runId !== run.runId) fail("storage object is outside the disposable run");
    if (!object.key.startsWith(`${run.organizationId}/`)) fail("storage object key is outside the disposable organization prefix");
  }

  // Audit rows are retained by policy. The deletion plan never includes them.
  const preservedStorage = new Set((snapshot.preservedStorageObjects || []).map((object) => `${object.bucket}:${object.key}`));
  const operations: DisposableCleanupOperation[] = snapshot.storageObjects.filter((object) => !preservedStorage.has(`${object.bucket}:${object.key}`)).map((object) => ({
    kind: "storage_delete", bucket: object.bucket, key: object.key,
  }));
  for (const table of PROCUREMENT_CLEANUP_ORDER) {
    for (const record of snapshot.records.filter((item) => item.table === table && !isPreservedGSubmittedInvoice(item) && !isPreservedGInvoiceChild(item) && !isPreservedGControlPlaneRecord(item) && !isPreservedGPurchaseRecord(item) && !isPreservedGApprovedCreditRecord(item) && !isPreservedGRuntimeE2EPayment(item) && !isPreservedGRuntimeE2EPaymentChild(item))) {
      if (!allowedIds.has(`${table}:${record.id}`)) fail("record manifest changed during planning");
      operations.push({ kind: "record_delete", table, id: record.id });
    }
  }
  if (!(run.organizationId === PRESERVED_G_CONTROL_PLANE.organizationId && snapshot.authUserId === PRESERVED_G_CONTROL_PLANE.authUserId)) operations.push({ kind: "auth_user_delete", userId: snapshot.authUserId });
  return operations;
}

export const disposableProcurementCleanupPolicy = {
  audit: "retain",
  approvedOrPostedRecords: "allowed only for exact marked disposable run",
  organizations: "explicit SITEQUBE_TEST_* only",
  storage: "organization and run marker required",
} as const;
