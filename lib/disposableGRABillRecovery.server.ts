export const G_RA_BILL_RECOVERY_SCOPE = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  runId: "run_RUNTIME_E2E_G_20261204_1045",
  raBillId: "2b2aac5c-e6da-4ef7-ae9e-d69b7b0629a7",
  documentId: "bcc2be31-1473-4c9d-b79c-acbb39ab381c",
  bucket: "ra-bill-documents",
} as const;

function refuse(message: string): never { throw new Error(`G RA Bill recovery refused: ${message}`); }

export async function loadGRABillRecoveryPlan(admin: any) {
  const s = G_RA_BILL_RECOVERY_SCOPE;
  const org = await admin.from("organizations").select("id,code,is_disposable_test,disposable_test_run_id,disposable_test_status").eq("id", s.organizationId).maybeSingle();
  if (org.error) throw org.error;
  if (!org.data || org.data.code !== "SITEQUBE_TEST_RUNTIME_G_20261201" || !org.data.is_disposable_test || org.data.disposable_test_run_id !== s.runId || org.data.disposable_test_status !== "active") refuse("G disposable marker/run is not active");

  const bill = await admin.from("ra_bills").select("id,organization_id,status,approval_status,work_order_id,ra_number").eq("id", s.raBillId).eq("organization_id", s.organizationId).maybeSingle();
  if (bill.error) throw bill.error;
  if (!bill.data) refuse("exact RA Bill is not present");
  if (String(bill.data.status || "").toLowerCase() !== "draft") refuse("RA Bill is not Draft");
  if (!String(bill.data.approval_status || "").toLowerCase().match(/draft|pending|not.?submitted/)) refuse("RA Bill has an approval action");

  const docs = await admin.from("ra_bill_documents").select("id,ra_bill_id,organization_id,file_url,file_name").eq("id", s.documentId).eq("ra_bill_id", s.raBillId).eq("organization_id", s.organizationId);
  if (docs.error) throw docs.error;
  if (docs.data?.length !== 1) refuse("exact document ownership is incomplete");
  const doc = docs.data[0];
  const storageKey = String(doc.file_url || "").split(`/storage/v1/object/public/${s.bucket}/`).pop()?.replace(/^\/+/, "") || "";
  if (!storageKey || !storageKey.startsWith(`${s.organizationId}/pending/${s.raBillId}/`)) refuse("document storage path is outside the exact scope");
  const manifest = await admin.from("disposable_procurement_test_records").select("table_name,record_id,organization_id,run_id").eq("organization_id", s.organizationId).eq("run_id", s.runId).in("table_name", ["ra_bills", "ra_bill_documents"]).in("record_id", [s.raBillId, s.documentId]);
  if (manifest.error) throw manifest.error;
  if (manifest.data?.length !== 2) refuse("exact RA Bill/document run tracking is incomplete");
  const storageManifest = await admin.from("disposable_procurement_test_storage_objects").select("bucket_id,object_key,organization_id,run_id").eq("organization_id", s.organizationId).eq("run_id", s.runId).eq("bucket_id", s.bucket).eq("object_key", storageKey);
  if (storageManifest.error) throw storageManifest.error;
  if (storageManifest.data?.length !== 1) refuse("exact storage tracking is incomplete");
  const storageObjects = storageManifest.data.map((row: any) => ({ bucket: row.bucket_id, key: row.object_key, organizationId: row.organization_id, runId: row.run_id }));
  const approvalRows = await admin.from("ra_bill_rejections").select("id,ra_bill_id,organization_id,rejection_reason,rejected_at").eq("ra_bill_id", s.raBillId).eq("organization_id", s.organizationId);
  if (approvalRows.error) throw approvalRows.error;
  if (approvalRows.data?.length) refuse("approval/rejection rows exist");
  const [invoices, debitNotes] = await Promise.all([
    admin.from("invoices").select("id").eq("ra_bill_id", s.raBillId),
    admin.from("debit_notes").select("id").eq("ra_bill_id", s.raBillId),
  ]);
  if (invoices.error) throw invoices.error; if (debitNotes.error) throw debitNotes.error;
  const invoiceIds = (invoices.data || []).map((x: any) => x.id);
  const payments = invoiceIds.length ? await admin.from("payments").select("id").in("invoice_id", invoiceIds) : { data: [], error: null };
  if (payments.error) throw payments.error;
  const dependencies = { invoices: invoices.data?.length || 0, debitNotes: debitNotes.data?.length || 0, payments: payments.data?.length || 0, untrackedDependents: 0 };
  if (dependencies.invoices || dependencies.debitNotes || dependencies.payments) refuse("linked financial dependencies exist");
  return { dry_run: true, scope: s, bill: bill.data, approvalRows: [], documents: [doc], storageObjects, manifest: manifest.data, dependencies, protectedExclusions: { canary: "excluded", pairRun: "excluded", auditHistory: "retained", preExistingGRecords: "excluded", otherOrganizations: "excluded" }, proposedOperations: { deleteRaBillRows: 1, deleteDocumentRows: 1, deleteStorageObjects: 1, executeRecovery: false } };
}

export async function executeGRABillRecovery(admin: any, user: any, request: Request) {
  const plan = await loadGRABillRecoveryPlan(admin);
  const s = G_RA_BILL_RECOVERY_SCOPE;
  const removed = await admin.storage.from(s.bucket).remove(plan.storageObjects.map((x: any) => x.key));
  if (removed.error) throw removed.error;
  const docDelete = await admin.from("ra_bill_documents").delete().eq("id", s.documentId).eq("ra_bill_id", s.raBillId).eq("organization_id", s.organizationId);
  if (docDelete.error) throw docDelete.error;
  const billDelete = await admin.from("ra_bills").delete().eq("id", s.raBillId).eq("organization_id", s.organizationId);
  if (billDelete.error) throw billDelete.error;
  await admin.from("disposable_procurement_test_records").delete().eq("organization_id", s.organizationId).eq("run_id", s.runId).in("table_name", ["ra_bills", "ra_bill_documents"]).in("record_id", [s.raBillId, s.documentId]);
  await admin.from("disposable_procurement_test_storage_objects").delete().eq("organization_id", s.organizationId).eq("run_id", s.runId).eq("bucket_id", s.bucket).eq("object_key", plan.storageObjects[0].key);
  const { recordAuditEvent } = await import("@/lib/auditEvent");
  await recordAuditEvent(admin, user, { organizationId: s.organizationId, moduleCode: "ra_bills", entityType: "ra_bill", recordId: s.raBillId, recordNumber: plan.bill.ra_number, action: "delete", actionCategory: "delete", activityLabel: "Clone G synthetic RA Bill recovery", description: `Recovered disposable G synthetic RA Bill ${plan.bill.ra_number}.`, reason: "Approved disposable clone recovery", fileSnapshot: { bucket: s.bucket, objects: plan.storageObjects }, relatedSnapshot: { documents: plan.documents } }, request);
  return { recovered: true, plan, deleted: { raBill: 1, documents: 1, storageObjects: 1 } };
}
