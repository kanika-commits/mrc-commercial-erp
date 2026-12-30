import { buildDisposableProcurementCleanupPlan, isPreservedGApprovedCreditRecord, isPreservedGSubmittedInvoice, isPreservedGPurchaseRecord, isPreservedGRuntimeE2EPayment, isPreservedGRuntimeE2EPaymentChild, isPreservedGRuntimeE2EPaymentStorageObject, PRESERVED_G_APPROVED_CREDIT_NOTE, PRESERVED_G_RUNTIME_E2E_CREDIT_NOTE, PRESERVED_G_APPROVED_PURCHASE_ORDER, PRESERVED_G_CONTROL_PLANE, PRESERVED_G_SUBMITTED_INVOICE, PRESERVED_G_RUNTIME_E2E_INVOICE, PRESERVED_G_RUNTIME_E2E_PAYMENT, type DisposableCleanupSnapshot, type TrackedTestRecord } from "@/lib/disposableOrganizationTestLifecycle";

export const DISPOSABLE_PROCUREMENT_TEST_FLAG = "SITEQUBE_DISPOSABLE_TESTS_ENABLED";

function isUnavailableMarkerSchemaError(error: any) {
  return ["42703", "PGRST204"].includes(String(error?.code || ""));
}

const DIRECT_ORGANIZATION_TABLES = new Set([
  "procurement_uoms", "procurement_item_types", "procurement_item_groups", "procurement_items",
  "procurement_site_item_approved_makes", "procurement_company_letterheads", "procurement_address_contacts", "purchase_requisitions", "purchase_requisition_items",
  "purchase_requisition_events", "purchase_requisition_documents", "purchase_requisition_activity_events",
  "purchase_requisition_approval_configurations", "purchase_requisition_approval_layers",
  "purchase_requisition_approval_configuration_events", "purchase_requisition_approval_steps",
  "purchase_requisition_line_approval_state", "purchase_requisition_line_approval_steps",
  "procurement_purchase_order_templates", "procurement_company_letterheads", "procurement_address_contacts", "procurement_purchase_orders", "procurement_purchase_order_items",
  "procurement_purchase_order_events", "procurement_purchase_order_documents", "procurement_goods_receipts",
  "procurement_goods_receipt_items", "procurement_goods_receipt_events", "procurement_goods_receipt_documents",
  "procurement_goods_receipt_verified_values", "procurement_inventory_balances", "procurement_inventory_movements",
  "procurement_material_issues", "procurement_material_issue_items", "procurement_material_issue_events", "procurement_company_letterhead_versions",
  "invoices", "payments", "ra_bills", "debit_notes",
  "invoice_documents", "payment_documents", "ra_bill_documents", "ra_bill_rejections",
  "debit_note_documents", "debit_note_rejections", "credit_notes", "credit_note_documents",
  "credit_note_rejections", "credit_note_audit",
]);

const STATUS_TABLES = new Set([
  "procurement_item_types", "procurement_item_groups", "procurement_items", "procurement_site_item_approved_makes", "procurement_company_letterheads",
  "purchase_requisitions", "procurement_purchase_order_templates", "procurement_purchase_order_template_versions",
  "procurement_purchase_orders", "procurement_purchase_order_documents", "procurement_goods_receipts",
  "procurement_goods_receipt_documents", "procurement_material_issues",
  "invoices", "payments", "ra_bills", "debit_notes",
]);

const DISPOSABLE_STORAGE_BUCKETS = [
  "purchase-requisition-documents",
  "procurement-rfq-quotation-documents",
  "procurement-company-letterhead-assets",
  "procurement-po-template-documents",
  "invoice-documents", "payment-documents", "ra-bill-documents", "debit-note-documents", "credit-note-documents",
] as const;

function featureEnabled() {
  return process.env[DISPOSABLE_PROCUREMENT_TEST_FLAG] === "true";
}

function fail(message: string): never {
  throw new Error(`Disposable Procurement cleanup refused: ${message}`);
}

function isDisposableOrganization(row: any, organizationId: string, runId: string) {
  return row?.id === organizationId && row.is_disposable_test === true && ["active", "cleaning"].includes(row.disposable_test_status) && row.disposable_test_run_id === runId && /^SITEQUBE_TEST_[A-Z0-9_-]+$/.test(String(row.code || ""));
}

async function findUntrackedRows(admin: any, organizationId: string, records: TrackedTestRecord[]) {
  const manifest = new Set(records.map((row) => `${row.table}:${row.id}`));
  // A new disposable run must not mistake rows already proven by an earlier
  // exact run for untracked data.  The ownership evidence is the tracker
  // itself, never timestamps or a run-id-shaped application column.
  const prior = await admin.from("disposable_procurement_test_records").select("table_name,record_id,organization_id").eq("organization_id", organizationId);
  if (prior.error) throw prior.error;
  const proven = new Set((prior.data || []).map((row: any) => `${row.table_name}:${row.record_id}`));
  const hrPrior = await admin.from("disposable_hr_labour_test_records").select("table_name,record_id,organization_id").eq("organization_id", organizationId);
  if (hrPrior.error) throw hrPrior.error;
  for (const row of hrPrior.data || []) proven.add(`${row.table_name}:${row.record_id}`);
  const protectedInvoiceDocumentIds = new Set<string>();
  if (organizationId === PRESERVED_G_SUBMITTED_INVOICE.organizationId) {
    const documents = await admin.from("invoice_documents").select("id,invoice_id").eq("organization_id", organizationId).in("invoice_id", [PRESERVED_G_SUBMITTED_INVOICE.id, PRESERVED_G_RUNTIME_E2E_INVOICE.id]);
    if (documents.error) throw documents.error;
    for (const row of documents.data || []) protectedInvoiceDocumentIds.add(String(row.id));
    proven.add(`invoices:${PRESERVED_G_SUBMITTED_INVOICE.id}`);
    proven.add(`invoices:${PRESERVED_G_RUNTIME_E2E_INVOICE.id}`);
    for (const id of protectedInvoiceDocumentIds) proven.add(`invoice_documents:${id}`);
  }
  const untracked: Array<{ table: string; id: string; organizationId: string }> = [];
  for (const table of DIRECT_ORGANIZATION_TABLES) {
    const result = await admin.from(table).select("id,organization_id").eq("organization_id", organizationId);
    if (result.error) throw result.error;
    for (const row of result.data || []) if (!manifest.has(`${table}:${row.id}`) && !proven.has(`${table}:${row.id}`)) untracked.push({ table, id: row.id, organizationId });
  }

  // These two tables inherit ownership through a parent and therefore do not
  // expose organization_id in the historical schema.
  const makes = await admin.from("purchase_requisition_item_approved_makes").select("id,requisition_item_id");
  if (makes.error) throw makes.error;
  const versions = await admin.from("procurement_purchase_order_template_versions").select("id,template_id");
  if (versions.error) throw versions.error;
  const trackedItems = new Set(records.filter((r) => r.table === "purchase_requisition_items").map((r) => r.id));
  const trackedTemplates = new Set(records.filter((r) => r.table === "procurement_purchase_order_templates").map((r) => r.id));
  for (const row of makes.data || []) if (trackedItems.has(row.requisition_item_id) && !manifest.has(`purchase_requisition_item_approved_makes:${row.id}`) && !proven.has(`purchase_requisition_item_approved_makes:${row.id}`)) untracked.push({ table: "purchase_requisition_item_approved_makes", id: row.id, organizationId });
  for (const row of versions.data || []) if (trackedTemplates.has(row.template_id) && !manifest.has(`procurement_purchase_order_template_versions:${row.id}`) && !proven.has(`procurement_purchase_order_template_versions:${row.id}`)) untracked.push({ table: "procurement_purchase_order_template_versions", id: row.id, organizationId });
  return untracked;
}

async function listOwnedStorageObjects(admin: any, bucket: string, prefix: string, depth = 0): Promise<Array<{ bucket_id: string; name: string; id: string | null; created_at: string | null }>> {
  if (depth > 12) fail("storage path nesting exceeds the disposable cleanup limit");
  const objects: Array<{ bucket_id: string; name: string; id: string | null; created_at: string | null }> = [];
  let offset = 0;
  while (true) {
    const result = await admin.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (result.error) {
      const status = Number(result.error.status || result.error.statusCode || 0);
      if (status === 404 && prefix === "") return objects;
      throw result.error;
    }
    const rows = result.data || [];
    for (const row of rows) {
      const name = String(row?.name || "").trim();
      if (!name) continue;
      const path = prefix ? `${prefix}/${name}` : name;
      if (row.id || row.metadata) objects.push({ bucket_id: bucket, name: path, id: row.id || null, created_at: row.created_at || null });
      else objects.push(...await listOwnedStorageObjects(admin, bucket, path, depth + 1));
    }
    if (rows.length < 1000) break;
    offset += rows.length;
  }
  return objects;
}

async function loadSnapshot(admin: any, organizationId: string, runId: string): Promise<DisposableCleanupSnapshot> {
  const organization = await admin.from("organizations").select("id,code,is_disposable_test,disposable_test_run_id,disposable_test_auth_user_id,disposable_test_status").eq("id", organizationId).maybeSingle();
  if (organization.error) throw organization.error;
  if (!isDisposableOrganization(organization.data, organizationId, runId)) fail("organization marker, code, status, or run ID does not match");

  const recordsResult = await admin.from("disposable_procurement_test_records").select("table_name,record_id,organization_id,run_id").eq("organization_id", organizationId).eq("run_id", runId);
  if (recordsResult.error) throw recordsResult.error;
  const records: TrackedTestRecord[] = (recordsResult.data || []).map((row: any) => ({ table: row.table_name, id: row.record_id, organizationId: row.organization_id, runId: row.run_id }));
  if (organizationId === PRESERVED_G_APPROVED_CREDIT_NOTE.organizationId) {
    const [creditNote, audit] = await Promise.all([
      admin.from("credit_notes").select("id,organization_id,status").eq("id", PRESERVED_G_APPROVED_CREDIT_NOTE.id).eq("organization_id", organizationId).maybeSingle(),
      admin.from("credit_note_audit").select("id,credit_note_id,organization_id,action").eq("id", PRESERVED_G_APPROVED_CREDIT_NOTE.auditId).eq("credit_note_id", PRESERVED_G_APPROVED_CREDIT_NOTE.id).eq("organization_id", organizationId).maybeSingle(),
    ]);
    if (creditNote.error) throw creditNote.error;
    if (audit.error) throw audit.error;
    if (creditNote.data?.status === "Approved" && audit.data?.action === "approved") {
      if (!records.some((row) => row.table === "credit_notes" && row.id === creditNote.data.id)) records.push({ table: "credit_notes", id: creditNote.data.id, organizationId, runId });
      if (!records.some((row) => row.table === "credit_note_audit" && row.id === audit.data.id)) records.push({ table: "credit_note_audit", id: audit.data.id, organizationId, runId });
    }
  }
  if (organizationId === PRESERVED_G_RUNTIME_E2E_CREDIT_NOTE.organizationId) {
    const [creditNote, audit] = await Promise.all([
      admin.from("credit_notes").select("id,organization_id,status,approval_status").eq("id", PRESERVED_G_RUNTIME_E2E_CREDIT_NOTE.id).eq("organization_id", organizationId).maybeSingle(),
      admin.from("credit_note_audit").select("id,credit_note_id,organization_id,action").eq("id", PRESERVED_G_RUNTIME_E2E_CREDIT_NOTE.auditId).eq("credit_note_id", PRESERVED_G_RUNTIME_E2E_CREDIT_NOTE.id).eq("organization_id", organizationId).maybeSingle(),
    ]);
    if (creditNote.error) throw creditNote.error;
    if (audit.error) throw audit.error;
    if (creditNote.data?.approval_status === "Approved" && audit.data?.action === "approved") {
      if (!records.some((row) => row.table === "credit_notes" && row.id === creditNote.data.id)) records.push({ table: "credit_notes", id: creditNote.data.id, organizationId, runId: PRESERVED_G_RUNTIME_E2E_CREDIT_NOTE.runId, status: creditNote.data.status });
      if (!records.some((row) => row.table === "credit_note_audit" && row.id === audit.data.id)) records.push({ table: "credit_note_audit", id: audit.data.id, organizationId, runId: PRESERVED_G_RUNTIME_E2E_CREDIT_NOTE.runId });
    }
  }
  if (organizationId === PRESERVED_G_RUNTIME_E2E_PAYMENT.organizationId) {
    const payment = await admin.from("payments").select("id,organization_id,status").eq("id", PRESERVED_G_RUNTIME_E2E_PAYMENT.id).eq("organization_id", organizationId).maybeSingle();
    if (payment.error) throw payment.error;
    if (payment.data?.status === "Completed") {
      if (!records.some((row) => row.table === "payments" && row.id === payment.data.id)) records.push({ table: "payments", id: payment.data.id, organizationId, runId: PRESERVED_G_RUNTIME_E2E_PAYMENT.runId, status: payment.data.status });
      const documents = await admin.from("payment_documents").select("id,payment_id,organization_id").eq("payment_id", payment.data.id).eq("organization_id", organizationId);
      if (documents.error) throw documents.error;
      for (const document of documents.data || []) if (!records.some((row) => row.table === "payment_documents" && row.id === document.id)) records.push({ table: "payment_documents", id: document.id, organizationId, runId: PRESERVED_G_RUNTIME_E2E_PAYMENT.runId, parentTable: "payments", parentId: document.payment_id });
    }
  }
  if (organizationId === PRESERVED_G_APPROVED_PURCHASE_ORDER.organizationId) {
    const protectedPo = await admin.from("procurement_purchase_orders").select("id,status,organization_id").eq("id", PRESERVED_G_APPROVED_PURCHASE_ORDER.id).eq("organization_id", organizationId).maybeSingle();
    if (protectedPo.error) throw protectedPo.error;
    if (protectedPo.data && protectedPo.data.status !== "approved") throw new Error("Disposable Procurement cleanup refused: protected G Purchase Order is not approved.");
    if (protectedPo.data) {
      const childQueries = await Promise.all([
        admin.from("procurement_purchase_order_items").select("id,purchase_order_id").eq("purchase_order_id", protectedPo.data.id),
        admin.from("procurement_purchase_order_events").select("id,purchase_order_id").eq("purchase_order_id", protectedPo.data.id),
        admin.from("procurement_purchase_order_documents").select("id,purchase_order_id").eq("purchase_order_id", protectedPo.data.id),
      ]);
      for (const result of childQueries) if (result.error) throw result.error;
      const childIds = new Map<string, string>();
      childQueries.forEach((result, index) => { const table = ["procurement_purchase_order_items", "procurement_purchase_order_events", "procurement_purchase_order_documents"][index]; for (const row of result.data || []) childIds.set(`${table}:${row.id}`, table); });
      for (const record of records) if (isPreservedGPurchaseRecord(record) || childIds.has(`${record.table}:${record.id}`)) record.protected = true;
    }
  }
  const protectedInvoiceIds = records.filter(isPreservedGSubmittedInvoice).map((row) => row.id);
  if (organizationId === PRESERVED_G_SUBMITTED_INVOICE.organizationId) for (const id of [PRESERVED_G_SUBMITTED_INVOICE.id, PRESERVED_G_RUNTIME_E2E_INVOICE.id]) if (!protectedInvoiceIds.includes(id)) protectedInvoiceIds.push(id);
  if (protectedInvoiceIds.length) {
    const documents = await admin.from("invoice_documents").select("id,invoice_id,organization_id").in("invoice_id", protectedInvoiceIds).eq("organization_id", organizationId);
    if (documents.error) throw documents.error;
    for (const document of documents.data || []) {
      const tracked = records.find((row) => row.table === "invoice_documents" && row.id === document.id);
      if (tracked) { tracked.parentTable = "invoices"; tracked.parentId = document.invoice_id; }
      else if (organizationId === PRESERVED_G_SUBMITTED_INVOICE.organizationId && document.invoice_id === PRESERVED_G_SUBMITTED_INVOICE.id) {
        records.push({ table: "invoice_documents", id: document.id, organizationId, runId: PRESERVED_G_SUBMITTED_INVOICE.runId, parentTable: "invoices", parentId: document.invoice_id });
      }
    }
  }
  const storageResult = await admin.from("disposable_procurement_test_storage_objects").select("bucket_id,object_key,organization_id,run_id").eq("organization_id", organizationId).eq("run_id", runId);
  if (storageResult.error) throw storageResult.error;
  const untrackedDependents = await findUntrackedRows(admin, organizationId, records);
  const storageRows = (storageResult.data || []).map((row: any) => ({ bucket: row.bucket_id, key: row.object_key, organizationId: row.organization_id, runId: row.run_id }));
  const allStorageResult = await admin.from("disposable_procurement_test_storage_objects").select("bucket_id,object_key,organization_id").eq("organization_id", organizationId);
  if (allStorageResult.error) throw allStorageResult.error;
  const provenStorage = new Set((allStorageResult.data || []).map((row: any) => `${row.bucket_id}:${row.object_key}`));
  const allHrStorageResult = await admin.from("disposable_hr_labour_test_storage_objects").select("bucket_id,object_key,organization_id").eq("organization_id", organizationId);
  if (allHrStorageResult.error) throw allHrStorageResult.error;
  for (const row of allHrStorageResult.data || []) provenStorage.add(`${row.bucket_id}:${row.object_key}`);
  const storageManifest = new Set(storageRows.map((row: { bucket: string; key: string }) => `${row.bucket}:${row.key}`));
  const storageObjectsRaw = (await Promise.all(DISPOSABLE_STORAGE_BUCKETS.map((bucket) => listOwnedStorageObjects(admin, bucket, organizationId)))).flat();
  const flaggedStorageDiagnostics: NonNullable<DisposableCleanupSnapshot["flaggedStorageDiagnostics"]> = [];
  for (const row of storageObjectsRaw) {
    const isProtectedCanaryFile = organizationId === PRESERVED_G_SUBMITTED_INVOICE.organizationId
      && row.bucket_id === "invoice-documents"
      && [PRESERVED_G_SUBMITTED_INVOICE.id, PRESERVED_G_RUNTIME_E2E_INVOICE.id].some((id) => row.name.includes(`/${id}/`));
    const exactTrackerMatch = provenStorage.has(`${row.bucket_id}:${row.name}`);
    if (!storageManifest.has(`${row.bucket_id}:${row.name}`) && !exactTrackerMatch && !isProtectedCanaryFile) {
      untrackedDependents.push({ table: "storage.objects", id: row.name, organizationId });
      flaggedStorageDiagnostics.push({ bucket: "[redacted]", objectId: row.id, createdAt: row.created_at, exactTrackerMatch });
    }
  }
  const danglingStorageDiagnostics: NonNullable<DisposableCleanupSnapshot["danglingStorageDiagnostics"]> = [];
  for (const row of storageRows) {
    if ((storageObjectsRaw || []).some((object: any) => object.bucket_id === row.bucket && object.name === row.key)) continue;
    // The tracker is retained as historical evidence, but an already-absent
    // object cannot produce a storage delete operation and is not an
    // untracked visible object. Keep this as a redacted diagnostic only.
    danglingStorageDiagnostics.push({ bucket: "[redacted]", objectId: null, createdAt: null, trackerRun: row.runId });
  }
  // Only objects present in this exact run's storage manifest may become
  // deletion operations. Historical objects are still inspected above for
  // provenance, but must never be relabelled as current-run data.
  const storageObjects = storageObjectsRaw
    .filter((row) => storageManifest.has(`${row.bucket_id}:${row.name}`))
    .map((row) => ({ bucket: row.bucket_id, key: row.name, organizationId, runId }));

  for (const table of STATUS_TABLES) {
    const ids = records.filter((row) => row.table === table).map((row) => row.id);
    if (!ids.length) continue;
    const result = await admin.from(table).select("id,status").in("id", ids);
    if (result.error) throw result.error;
    const statuses = new Map((result.data || []).map((row: any) => [row.id, row.status]));
    for (const record of records.filter((row) => row.table === table)) record.status = (statuses.get(record.id) as string | null | undefined) || null;
  }

  const preservedRecords = [
    ...records.filter((record) => isPreservedGSubmittedInvoice(record) || (record.table === "invoice_documents" && record.parentId && protectedInvoiceIds.includes(record.parentId))),
    ...(organizationId === PRESERVED_G_SUBMITTED_INVOICE.organizationId && !records.some((record) => isPreservedGSubmittedInvoice(record)) ? [{ ...PRESERVED_G_SUBMITTED_INVOICE, runId: PRESERVED_G_SUBMITTED_INVOICE.runId }] : []),
    ...records.filter((record) => isPreservedGPurchaseRecord(record)),
    ...records.filter((record) => isPreservedGApprovedCreditRecord(record)),
    ...records.filter((record) => isPreservedGRuntimeE2EPayment(record) || isPreservedGRuntimeE2EPaymentChild(record)),
  ];
  const preservedStorageObjects = storageObjectsRaw
    .filter((object) => protectedInvoiceIds.some((invoiceId) => object.bucket_id === "invoice-documents" && object.name.includes(`/${invoiceId}/`)) || isPreservedGRuntimeE2EPaymentStorageObject({ organizationId, bucket: object.bucket_id, key: object.name }))
    .map((object) => ({ bucket: object.bucket_id, key: object.name, organizationId, runId: PRESERVED_G_SUBMITTED_INVOICE.runId }));
  const preservedControlPlane = [
    ...records.filter((record) => record.table === "organization_modules" && record.organizationId === organizationId).map((record) => ({ kind: "organization_module" as const, id: record.id, reason: "G organization access is baseline control-plane state and is never disposable-run-owned." })),
    ...(organization.data.disposable_test_auth_user_id === "5a23e835-170e-457c-bdf8-d4d96f35ef7e" ? [{ kind: "auth_user" as const, id: "5a23e835-170e-457c-bdf8-d4d96f35ef7e", reason: "G control-plane Auth user is protected regardless of disposable run tags." }] : []),
  ];
  return {
    run: { runId, organizationId, organizationCode: String(organization.data.code), status: "active" },
    records,
    untrackedDependents,
    flaggedStorageDiagnostics,
    danglingStorageDiagnostics,
    storageObjects,
    auditRecordIds: [],
    authUserId: String(organization.data.disposable_test_auth_user_id || ""),
    preservedRecords,
    preservedStorageObjects,
    exclusionProof: {
      preExistingExcluded: true,
      foreignOrganizationExcluded: true,
      scope: "Manifest rows and storage objects are queried by exact organization_id and run_id; cleanup operations are generated only from that scoped manifest.",
    },
    preservedControlPlane,
  };
}

export async function startDisposableProcurementTest(admin: any, organizationId: string, runId: string, authUserId: string) {
  if (!featureEnabled()) fail(`${DISPOSABLE_PROCUREMENT_TEST_FLAG} is not enabled`);
  if (!/^run_[A-Z0-9_-]+$/.test(runId)) fail("run ID must match run_* and be unique");
  const row = await admin.from("organizations").select("id,code,status,is_disposable_test,disposable_test_run_id").eq("id", organizationId).maybeSingle();
  if (row.error) throw row.error;
  if (!row.data || row.data.status !== "active" || !/^SITEQUBE_TEST_[A-Z0-9_-]+$/.test(String(row.data.code || ""))) fail("only an explicitly named disposable clone organization may be marked");
  const authUser = await admin.auth.admin.getUserById(authUserId);
  if (authUser.error || !authUser.data?.user) fail("the provisioning Auth user could not be verified server-side");
  if (row.data.is_disposable_test && row.data.disposable_test_run_id !== runId) fail("organization already has another disposable test run");
  const update = await admin.from("organizations").update({ is_disposable_test: true, disposable_test_run_id: runId, disposable_test_auth_user_id: authUserId, disposable_test_status: "active" }).eq("id", organizationId);
  if (update.error) throw update.error;
  return { organizationId, runId };
}

/** Called by server-side Procurement storage writers after a successful upload. */
export async function trackDisposableProcurementStorageObject(admin: any, organizationId: string, bucket: string, key: string) {
  const marker = await admin.from("organizations").select("is_disposable_test,disposable_test_run_id,disposable_test_status").eq("id", organizationId).maybeSingle();
  // Legacy Production schemas may not have optional disposable-run marker
  // columns. Tracking is post-upload bookkeeping and must not block uploads.
  if (marker.error && isUnavailableMarkerSchemaError(marker.error)) return;
  if (marker.error) throw marker.error;
  if (!marker.data?.is_disposable_test || marker.data.disposable_test_status !== "active" || !marker.data.disposable_test_run_id) return;
  const result = await admin.from("disposable_procurement_test_storage_objects").insert({ organization_id: organizationId, run_id: marker.data.disposable_test_run_id, bucket_id: bucket, object_key: key });
  if (result.error) throw result.error;
}

/** Track a row created by a supported disposable Procurement flow. */
export async function trackDisposableProcurementRecord(admin: any, organizationId: string, table: string, recordId: string) {
  if (!DIRECT_ORGANIZATION_TABLES.has(table)) throw new Error(`Disposable Procurement tracking refused for unsupported table ${table}.`);
  // Disposable tracking is optional test infrastructure. Production flows must
  // not require its marker columns or tables when the feature is disabled.
  if (!featureEnabled()) return;
  const marker = await admin.from("organizations").select("is_disposable_test,disposable_test_run_id,disposable_test_status").eq("id", organizationId).maybeSingle();
  // Disposable tracking is optional test infrastructure; ordinary writes must
  // remain usable against an older organization schema.
  if (marker.error && isUnavailableMarkerSchemaError(marker.error)) return;
  if (marker.error) throw marker.error;
  const runId = marker.data?.disposable_test_run_id;
  if (!marker.data?.is_disposable_test || marker.data.disposable_test_status !== "active" || !runId) return;
  const result = await admin.from("disposable_procurement_test_records").upsert({
    organization_id: organizationId,
    run_id: runId,
    table_name: table,
    record_id: recordId,
  }, { onConflict: "run_id,table_name,record_id", ignoreDuplicates: true });
  if (result.error) throw result.error;
}

export async function untrackDisposableProcurementStorageObject(admin: any, organizationId: string, bucket: string, key: string) {
  const result = await admin.from("disposable_procurement_test_storage_objects").delete().eq("organization_id", organizationId).eq("bucket_id", bucket).eq("object_key", key);
  if (result.error) throw result.error;
}

export async function executeDisposableProcurementCleanup(admin: any, organizationId: string, runId: string) {
  if (!featureEnabled()) fail(`${DISPOSABLE_PROCUREMENT_TEST_FLAG} is not enabled`);
  try {
    const snapshot = await loadSnapshot(admin, organizationId, runId);
    const plan = buildDisposableProcurementCleanupPlan(snapshot);
    if (snapshot.run.status === "active") {
      const mark = await admin.from("organizations").update({ disposable_test_status: "cleaning" }).eq("id", organizationId).eq("disposable_test_run_id", runId).eq("is_disposable_test", true).in("disposable_test_status", ["active", "cleaning"]);
      if (mark.error) throw mark.error;
    }
    for (const operation of plan) {
      if (operation.kind === "storage_delete") {
        const result = await admin.storage.from(operation.bucket).remove([operation.key]);
        if (result.error) throw result.error;
        await untrackDisposableProcurementStorageObject(admin, organizationId, operation.bucket, operation.key);
      }
    }
    // G's organization_modules rows are control-plane baseline access, even when
    // a legacy tracker row carries the active run ID. The planner excludes them,
    // and the assignment RPC is intentionally skipped so it cannot bypass that
    // protection at execution time.
    if (organizationId !== PRESERVED_G_CONTROL_PLANE.organizationId) {
      const assignmentCleanup = await admin.rpc("cleanup_disposable_procurement_assignment_rows", { p_organization_id: organizationId, p_run_id: runId });
      if (assignmentCleanup.error) throw assignmentCleanup.error;
    }
    const databaseCleanup = await admin.rpc("cleanup_disposable_procurement_records", { p_organization_id: organizationId, p_run_id: runId });
    if (databaseCleanup.error) throw databaseCleanup.error;
    const financeCleanup = await admin.rpc("cleanup_disposable_finance_records", { p_organization_id: organizationId, p_run_id: runId });
    if (financeCleanup.error) throw financeCleanup.error;
    for (const operation of plan) {
      if (operation.kind === "auth_user_delete") {
        const currentUser = await admin.auth.admin.getUserById(operation.userId);
        if (currentUser.error && currentUser.error.status !== 404 && currentUser.error.code !== "user_not_found") throw currentUser.error;
        if (currentUser.data?.user) {
          const result = await admin.auth.admin.deleteUser(operation.userId);
          if (result.error) throw result.error;
        }
      }
    }
    const records = await admin.from("disposable_procurement_test_records").delete().eq("organization_id", organizationId).eq("run_id", runId);
    if (records.error) throw records.error;
    const objects = await admin.from("disposable_procurement_test_storage_objects").delete().eq("organization_id", organizationId).eq("run_id", runId);
    if (objects.error) throw objects.error;
    const reset = await admin.from("organizations").update({ is_disposable_test: false, disposable_test_run_id: null, disposable_test_auth_user_id: null, disposable_test_status: "cleaned" }).eq("id", organizationId).eq("disposable_test_run_id", runId);
    if (reset.error) throw reset.error;
    return { ok: true, organizationId, runId, auditRetained: true, organizationShellRetained: true };
  } catch (error) {
    await admin.from("organizations").update({ disposable_test_status: "cleaning" }).eq("id", organizationId).eq("disposable_test_run_id", runId);
    const detail = error instanceof Error ? error.message : (() => {
      try { return JSON.stringify(error); } catch { return "Unknown cleanup error"; }
    })();
    throw new Error(`Disposable Procurement cleanup incomplete; retry is required. ${detail}`);
  }
}

export async function loadDisposableProcurementCleanupSnapshot(admin: any, organizationId: string, runId: string) {
  if (!featureEnabled()) fail(`${DISPOSABLE_PROCUREMENT_TEST_FLAG} is not enabled`);
  return loadSnapshot(admin, organizationId, runId);
}
