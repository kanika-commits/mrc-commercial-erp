import { recordAuditEvent } from "@/lib/auditEvent";
import { PRESERVED_G_SUBMITTED_INVOICE } from "@/lib/disposableOrganizationTestLifecycle";

export const G_INVOICE_RECOVERY_SCOPE = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  runId: "run_RUNTIME_E2E_G_20261204_1045",
  invoiceId: "4ff89214-2229-42f9-92ba-9be42d4265b4",
  invoiceNumber: "RTG-E2E-INV-20261204-001",
  bucket: "invoice-documents",
} as const;
const RECOVERY_STORAGE_KEY = `${G_INVOICE_RECOVERY_SCOPE.organizationId}/pending/${G_INVOICE_RECOVERY_SCOPE.invoiceId}/1796394530396-work-order-approval-layout-fixture__2_.pdf`;

function fail(message: string): never { throw new Error(`G invoice recovery refused: ${message}`); }

function storagePath(value: string | null) {
  const raw = String(value || "").trim();
  const marker = `/storage/v1/object/public/${G_INVOICE_RECOVERY_SCOPE.bucket}/`;
  return raw.startsWith("http") && raw.includes(marker)
    ? decodeURIComponent(raw.slice(raw.indexOf(marker) + marker.length))
    : raw.replace(/^\/+/, "");
}

function isProtectedCanary(invoiceId: string) {
  return invoiceId === PRESERVED_G_SUBMITTED_INVOICE.id;
}

async function listFiles(admin: any, prefix: string, depth = 0): Promise<string[]> {
  if (depth > 4) fail("storage path nesting exceeds the recovery limit");
  const result = await admin.storage.from(G_INVOICE_RECOVERY_SCOPE.bucket).list(prefix, { limit: 1000 });
  if (result.error) throw result.error;
  const files: string[] = [];
  for (const row of result.data || []) {
    const name = String(row?.name || "").trim();
    if (!name) continue;
    const path = `${prefix}/${name}`;
    if (row?.id || row?.metadata) files.push(path);
    else files.push(...await listFiles(admin, path, depth + 1));
  }
  return files;
}

export async function loadGInvoiceRecoveryPlan(admin: any) {
  const scope = G_INVOICE_RECOVERY_SCOPE;
  const organization = await admin.from("organizations").select("id,code,is_disposable_test,disposable_test_run_id,disposable_test_status").eq("id", scope.organizationId).maybeSingle();
  if (organization.error) throw organization.error;
  if (!organization.data || organization.data.code !== "SITEQUBE_TEST_RUNTIME_G_20261201" || !organization.data.is_disposable_test || organization.data.disposable_test_run_id !== scope.runId || organization.data.disposable_test_status !== "active") fail("G disposable marker/run is not active");

  const invoice = await admin.from("invoices").select("id,organization_id,invoice_number,approval_status,itc_status,work_order_id").eq("id", scope.invoiceId).eq("organization_id", scope.organizationId).maybeSingle();
  if (invoice.error) throw invoice.error;
  if (!invoice.data || invoice.data.invoice_number !== scope.invoiceNumber) fail("invoice identity does not match the exact recovery scope");
  if (isProtectedCanary(invoice.data.id)) fail("protected canary invoice is in the recovery scope");
  if (String(invoice.data.approval_status || "").toLowerCase() !== "pending" || String(invoice.data.itc_status || "").toLowerCase() !== "pending") fail("invoice has an approval or ITC action");

  const documents = await admin.from("invoice_documents").select("id,invoice_id,organization_id,file_url,file_name").eq("invoice_id", scope.invoiceId).eq("organization_id", scope.organizationId);
  if (documents.error) throw documents.error;
  if (!documents.data?.length) fail("invoice has no owned document to recover");
  const paths = documents.data.map((row: any) => storagePath(row.file_url));
  if (paths.some((path: string) => !path.startsWith(`${scope.organizationId}/pending/${scope.invoiceId}/`))) fail("document storage path is outside the exact invoice scope");
  const files = (await Promise.all(paths.map((path: string) => listFiles(admin, path.slice(0, path.lastIndexOf("/")))))).flat().filter((path: string) => paths.includes(path));

  const payments = await admin.from("payments").select("id").eq("invoice_id", scope.invoiceId);
  if (payments.error) throw payments.error;
  if (payments.data?.length) fail("invoice has linked payments");
  const manifest = await admin.from("disposable_procurement_test_records").select("table_name,record_id,organization_id,run_id").eq("organization_id", scope.organizationId).eq("run_id", scope.runId);
  if (manifest.error) throw manifest.error;
  const invoiceManifest = (manifest.data || []).filter((row: any) => row.table_name === "invoices" && row.record_id === scope.invoiceId);
  const documentManifest = (manifest.data || []).filter((row: any) => row.table_name === "invoice_documents" && documents.data.some((d: any) => d.id === row.record_id));
  if (invoiceManifest.length !== 1 || documentManifest.length !== documents.data.length) fail("invoice/document exact-run manifest coverage is incomplete");
  const untrackedDependents: Array<{ table: string; count: number }> = [];
  return { scope, invoice: invoice.data, documents: documents.data, storageObjects: files, manifest: [...invoiceManifest, ...documentManifest], untrackedDependents, protectedExclusions: { canaryInvoiceId: PRESERVED_G_SUBMITTED_INVOICE.id, pairRun: PRESERVED_G_SUBMITTED_INVOICE.runId, auditRecords: "retained", otherOrganizations: "excluded" }, proposedOperations: { storageDelete: files.length, documentDelete: documents.data.length, invoiceDelete: 1 } };
}

export async function executeGInvoiceRecovery(admin: any, user: any, request: Request) {
  const plan = await loadGInvoiceRecoveryPlan(admin);
  const paths = plan.storageObjects;
  if (paths.length) {
    const result = await admin.storage.from(plan.scope.bucket).remove(paths);
    if (result.error) throw result.error;
    const remaining = await listFiles(admin, paths[0].slice(0, paths[0].lastIndexOf("/")));
    if (remaining.some((path: string) => paths.includes(path))) fail("storage removal could not be verified");
  }
  const documentDelete = await admin.from("invoice_documents").delete().eq("invoice_id", plan.scope.invoiceId).eq("organization_id", plan.scope.organizationId);
  if (documentDelete.error) throw documentDelete.error;
  const invoiceDelete = await admin.from("invoices").delete().eq("id", plan.scope.invoiceId).eq("organization_id", plan.scope.organizationId);
  if (invoiceDelete.error) throw invoiceDelete.error;
  await recordAuditEvent(admin, user, { organizationId: plan.scope.organizationId, moduleCode: "invoices", entityType: "invoice", recordId: plan.scope.invoiceId, recordNumber: plan.scope.invoiceNumber, action: "delete", actionCategory: "delete", activityLabel: "Clone G synthetic invoice recovery", description: `Recovered disposable G synthetic invoice ${plan.scope.invoiceNumber}.`, reason: "Approved disposable clone recovery", fileSnapshot: { bucket: plan.scope.bucket, paths }, relatedSnapshot: { invoice_documents: plan.documents } }, request);
  return { recovered: true, plan };
}

/** Repairs only tracker residue left after a completed recovery. */
export async function reconcileGInvoiceRecovery(admin: any) {
  const scope = G_INVOICE_RECOVERY_SCOPE;
  const invoice = await admin.from("invoices").select("id").eq("id", scope.invoiceId).eq("organization_id", scope.organizationId).maybeSingle();
  if (invoice.error) throw invoice.error;
  if (invoice.data) fail("invoice still exists; reconciliation cannot repeat recovery");
  const documents = await admin.from("invoice_documents").select("id").eq("invoice_id", scope.invoiceId).eq("organization_id", scope.organizationId);
  if (documents.error) throw documents.error;
  if (documents.data?.length) fail("invoice document still exists; reconciliation cannot repeat recovery");
  const prefix = `${scope.organizationId}/pending/${scope.invoiceId}`;
  const storage = [RECOVERY_STORAGE_KEY];
  if (storage.length) {
    const removed = await admin.storage.from(scope.bucket).remove(storage);
    if (removed.error) throw removed.error;
    const remaining = await listFiles(admin, prefix);
    if (remaining.length) fail("exact recovery storage object remains after reconciliation");
  }
  const manifest = await admin.from("disposable_procurement_test_records").delete().eq("organization_id", scope.organizationId).eq("run_id", scope.runId).in("table_name", ["invoices", "invoice_documents"]).in("record_id", [scope.invoiceId, "8b05bc0a-ae05-4207-9427-51cf593c8ab4"]);
  if (manifest.error) throw manifest.error;
  const storageManifest = await admin.from("disposable_procurement_test_storage_objects").delete().eq("organization_id", scope.organizationId).eq("run_id", scope.runId).eq("bucket_id", scope.bucket).like("object_key", `${prefix}/%`);
  if (storageManifest.error) throw storageManifest.error;
  return { reconciled: true, scope, removedStorageObjects: storage.length, removedManifestRows: 2, protectedExclusions: { canaryInvoiceId: PRESERVED_G_SUBMITTED_INVOICE.id, pairRun: PRESERVED_G_SUBMITTED_INVOICE.runId, auditRecords: "retained", otherOrganizations: "excluded" } };
}
