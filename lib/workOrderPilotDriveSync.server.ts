import crypto from "node:crypto";
import { createWorkOrderDriveFolder, downloadDriveFile, listDriveFolderFiles, uploadDriveFile } from "@/src/lib/googleDrive";
import { renderApprovedWorkOrderPdfById, workOrderPdfFileName } from "@/lib/workOrderApprovedPdf.server";
import { assertOrganizationDocumentScope, loadOrganizationStorageConfig } from "@/lib/platformOrganizationStorage";
import { resolveWorkOrderDriveRouting } from "@/lib/organizationDriveRouting";
import { verifyWorkOrderDriveDocument } from "@/lib/workOrderDocumentLifecycle.server";
import { allocateWorkOrderDriveSerial, workOrderDriveFolderName, workOrderDrivePath } from "@/lib/workOrderDriveSerial.server";
import { loadVerifiedOrganizationDriveOperations } from "@/lib/organizationDrive";

const DOCUMENT_BUCKET = "work-order-documents";
const ORGANIZATION_DOCUMENT_BUCKET = "organization-work-order-documents";
const STALE_SYNC_MS = 10 * 60 * 1000;

const isDriveUrl = (value: unknown) => /^https:\/\/(drive|docs)\.google\.com\//.test(String(value || "").trim());
const clean = (value: unknown) => String(value ?? "").trim();
const safeName = (value: string) => value.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "document.pdf";

function storagePath(document: any) {
  const explicit = clean(document.file_path);
  if (explicit && !isDriveUrl(explicit)) return explicit.replace(/^\/+/, "");
  const raw = clean(document.file_url);
  if (!raw || isDriveUrl(raw)) return "";
  const marker = `/storage/v1/object/public/${DOCUMENT_BUCKET}/`;
  const index = raw.indexOf(marker);
  return index >= 0 ? decodeURIComponent(raw.slice(index + marker.length)) : raw.replace(/^\/+/, "");
}

export function assertConfiguredPilotDocument(organizationId: string, workOrderId: string, document: any) {
  assertOrganizationDocumentScope(organizationId, document?.organization_id, organizationId);
  if (document?.work_order_id !== workOrderId) throw new Error("Pilot Work Order document is linked to a different Work Order.");
  if (isDriveUrl(document?.file_url)) return "";
  const path = clean(document?.file_path || document?.file_url);
  if (!path) throw new Error("Pilot Work Order document has no storage path.");
  return path;
}

async function existingDriveFile(admin: any, organizationId: string, folderId: string, fileName: string) {
  const listed = await listDriveFolderFiles({ organizationId, folderId });
  return listed.files.find((file) => clean(file.file_name) === fileName) || null;
}

async function uploadOrReuse(admin: any, organizationId: string, folderId: string, fileName: string, bytes: Buffer, mimeType = "application/pdf") {
  const existing = await existingDriveFile(admin, organizationId, folderId, fileName);
  if (existing) {
    const fileId = await verifyWorkOrderDriveDocument(organizationId, existing.file_url, existing.file_id);
    const current = await downloadDriveFile({ organizationId, fileId });
    const desiredHash = crypto.createHash("sha256").update(bytes).digest("hex");
    const currentHash = crypto.createHash("sha256").update(Buffer.from(current.base64, "base64")).digest("hex");
    if (desiredHash === currentHash) return existing;
    const replacement = await uploadDriveFile({ organizationId, targetFolderId: folderId, fileName, mimeType, base64: bytes.toString("base64") });
    const drive = await loadVerifiedOrganizationDriveOperations(organizationId);
    await drive.provider.deleteFile({ accessToken: drive.accessToken, rootId: drive.config.drive_root_id!, fileId });
    return replacement;
  }
  return uploadDriveFile({ organizationId, targetFolderId: folderId, fileName, mimeType, base64: bytes.toString("base64") });
}

async function claimSync(admin: any, workOrderId: string, organizationId: string) {
  if (!organizationId) throw new Error("Pilot Work Order organization could not be resolved.");
  const { data: identity, error: identityError } = await admin.from("work_orders").select("id,organization_id,wo_number,approval_status,site_id,company_id,site:sites!work_orders_site_id_fkey(site_code),company:companies!work_orders_company_id_fkey(company_code)").eq("id", workOrderId).eq("organization_id", organizationId).maybeSingle();
  if (identityError) throw identityError;
  if (!identity) return { kind: "skip" as const, current: identity };
  if (String(identity.approval_status || "").toLowerCase() !== "approved") return { kind: "skip" as const, current: identity };

  const { data: current, error: currentError } = await admin.from("work_orders").select("id,organization_id,wo_number,approval_status,site_id,company_id,site:sites!work_orders_site_id_fkey(site_code),company:companies!work_orders_company_id_fkey(company_code),pilot_drive_sync_status,pilot_drive_sync_started_at").eq("id", workOrderId).eq("organization_id", organizationId).maybeSingle();
  if (currentError) throw currentError;
  if (!current) return { kind: "skip" as const, current };
  let storedFolder: any = null;
  if (current.pilot_drive_sync_status === "succeeded") {
    const { data, error } = await admin
      .from("work_order_drive_folders")
      .select("organization_id,work_order_id,drive_folder_id,ra_bills_folder_id,invoices_folder_id,debit_notes_folder_id,contractor_docs_folder_id")
      .eq("work_order_id", workOrderId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    if (error) throw error;
    storedFolder = data;
    const hierarchyComplete = Boolean(
      storedFolder?.drive_folder_id
      && storedFolder?.ra_bills_folder_id
      && storedFolder?.invoices_folder_id
      && storedFolder?.debit_notes_folder_id
      && storedFolder?.contractor_docs_folder_id
    );
    if (hierarchyComplete) return { kind: "done" as const, current };
  }
  const started = current.pilot_drive_sync_started_at ? new Date(current.pilot_drive_sync_started_at).getTime() : 0;
  if (current.pilot_drive_sync_status === "running" && Date.now() - started < STALE_SYNC_MS) return { kind: "busy" as const, current };
  let claimQuery = admin.from("work_orders").update({ pilot_drive_sync_status: "running", pilot_drive_sync_error: null, pilot_drive_sync_started_at: new Date().toISOString() }).eq("id", workOrderId).eq("organization_id", organizationId).eq("approval_status", "approved");
  if (current.pilot_drive_sync_status === "running") {
    claimQuery = claimQuery.eq("pilot_drive_sync_status", "running").eq("pilot_drive_sync_started_at", current.pilot_drive_sync_started_at);
  } else {
    const retryableStatuses = current.pilot_drive_sync_status === "succeeded"
      ? "pilot_drive_sync_status.eq.succeeded"
      : "pilot_drive_sync_status.is.null,pilot_drive_sync_status.eq.failed";
    claimQuery = claimQuery.or(retryableStatuses);
  }
  const { data: claimed, error: claimError } = await claimQuery.select("id").maybeSingle();
  if (claimError) throw claimError;
  if (!claimed) return { kind: "busy" as const, current };
  return { kind: "claimed" as const, current };
}

export async function syncPilotWorkOrderToDrive(admin: any, workOrderId: string, organizationId: string) {
  let claim;
  try {
    claim = await claimSync(admin, workOrderId, organizationId);
  } catch (error: any) {
    const message = error?.message || "Pilot Work Order Drive sync is unavailable until its sync schema is applied.";
    return { status: "unavailable", error: message };
  }
  if (claim.kind !== "claimed") return { status: claim.kind === "done" ? "succeeded" : claim.kind === "skip" ? "skipped" : "running" };
  let pdfFiled = false;
  let metadataPersisted = false;
  let supportingDocumentsFiled = false;
  try {
    const resolvedOrganizationId = String(claim.current?.organization_id || "");
    if (!resolvedOrganizationId || resolvedOrganizationId !== organizationId) throw new Error("Pilot Work Order organization scope changed during Drive sync.");
    const storageConfig = await loadOrganizationStorageConfig(admin, resolvedOrganizationId);
    resolveWorkOrderDriveRouting({
      tenantOrganizationId: resolvedOrganizationId,
      workOrder: { id: workOrderId, organization_id: resolvedOrganizationId },
      storageConfig,
    });
    const serialNo = await allocateWorkOrderDriveSerial(admin, resolvedOrganizationId, workOrderId);
    const { data: folder, error: folderError } = await admin.from("work_order_drive_folders").select("id,work_order_id,organization_id,drive_folder_id,drive_folder_name,ra_bills_folder_id,invoices_folder_id,debit_notes_folder_id,contractor_docs_folder_id").eq("work_order_id", workOrderId).eq("organization_id", resolvedOrganizationId).maybeSingle();
    if (folderError) throw folderError;
    if (folder) resolveWorkOrderDriveRouting({
      tenantOrganizationId: resolvedOrganizationId,
      workOrder: { id: workOrderId, organization_id: resolvedOrganizationId },
      storageConfig,
      storedFolder: folder,
    });
    const hasCompleteHierarchy = Boolean(folder?.drive_folder_id && folder?.ra_bills_folder_id && folder?.invoices_folder_id && folder?.debit_notes_folder_id && folder?.contractor_docs_folder_id);
    if (hasCompleteHierarchy) {
      const siteCode = String(claim.current.site?.site_code || "").trim();
      const companyCode = String(claim.current.company?.company_code || "").trim();
      if (folder.organization_id !== organizationId || folder.drive_folder_name !== workOrderDrivePath(serialNo, siteCode, companyCode, claim.current.wo_number)) {
        throw new Error("The stored Work Order Drive folder does not match the approved organization or serial name.");
      }
      const drive = await loadVerifiedOrganizationDriveOperations(organizationId);
      const root = drive.config.drive_root_id!;
      await Promise.all([
        drive.provider.verifyOrganizationFolder({ accessToken: drive.accessToken, rootId: root, folderId: folder.drive_folder_id, organizationId, expectedName: folder.drive_folder_name, expectedKey: `work-order:${claim.current.wo_number}` }),
        drive.provider.verifyOrganizationFolder({ accessToken: drive.accessToken, rootId: root, folderId: folder.ra_bills_folder_id, organizationId, expectedName: "RA Bills", expectedKey: `work-order:${claim.current.wo_number}:ra-bills` }),
        drive.provider.verifyOrganizationFolder({ accessToken: drive.accessToken, rootId: root, folderId: folder.invoices_folder_id, organizationId, expectedName: "Invoices", expectedKey: `work-order:${claim.current.wo_number}:invoices` }),
        drive.provider.verifyOrganizationFolder({ accessToken: drive.accessToken, rootId: root, folderId: folder.debit_notes_folder_id, organizationId, expectedName: "Debit Notes", expectedKey: `work-order:${claim.current.wo_number}:debit-notes` }),
        drive.provider.verifyOrganizationFolder({ accessToken: drive.accessToken, rootId: root, folderId: folder.contractor_docs_folder_id, organizationId, expectedName: "Contractor Docs", expectedKey: `work-order:${claim.current.wo_number}:contractor-docs` }),
      ]);
    }
    if (!hasCompleteHierarchy) {
      const { data: orderForFolder, error: orderForFolderError } = await admin.from("work_orders").select("id,organization_id,company_id,site_id,wo_number,site:sites!work_orders_site_id_fkey(site_code),company:companies!work_orders_company_id_fkey(company_code)").eq("id", workOrderId).eq("organization_id", resolvedOrganizationId).single();
      if (orderForFolderError) throw orderForFolderError;
      const siteCode = String(orderForFolder.site?.site_code || "").trim();
      const companyCode = String(orderForFolder.company?.company_code || "").trim();
      const createdFolder = await createWorkOrderDriveFolder(serialNo, siteCode, companyCode, orderForFolder.wo_number, orderForFolder.organization_id);
      const { error: folderSaveError } = await admin.from("work_order_drive_folders").upsert({ organization_id: orderForFolder.organization_id, work_order_id: workOrderId, drive_folder_id: createdFolder.folder_id, drive_folder_name: createdFolder.folder_name, ra_bills_folder_id: createdFolder.ra_bills_folder_id, invoices_folder_id: createdFolder.invoices_folder_id, debit_notes_folder_id: createdFolder.debit_notes_folder_id, contractor_docs_folder_id: createdFolder.contractor_docs_folder_id }, { onConflict: "work_order_id" });
      if (folderSaveError) throw folderSaveError;
    }

    const { data: currentFolder, error: currentFolderError } = await admin.from("work_order_drive_folders").select("organization_id,drive_folder_id,contractor_docs_folder_id").eq("work_order_id", workOrderId).maybeSingle();
    if (currentFolderError) throw currentFolderError;
    if (!currentFolder?.drive_folder_id) throw new Error("Work Order Drive folder is not linked.");
    const workOrderFolderId = currentFolder.drive_folder_id;

    const pdf = await renderApprovedWorkOrderPdfById(admin, workOrderId, organizationId);
    const { data: order, error: orderError } = await admin.from("work_orders").select("id,wo_number,organization_id,approved_at").eq("id", workOrderId).eq("organization_id", organizationId).single();
    if (orderError) throw orderError;
    const pdfName = workOrderPdfFileName(order.wo_number);
    const pdfFile = await uploadOrReuse(admin, organizationId, workOrderFolderId, pdfName, pdf);
    pdfFiled = true;
    const { error: pdfUpdateError } = await admin.from("work_orders").update({ generated_pdf_file_id: pdfFile.file_id, generated_pdf_file_url: pdfFile.file_url, generated_pdf_uploaded_at: new Date().toISOString(), generated_pdf_upload_key: `work-order:${workOrderId}:generated-pdf` }).eq("id", workOrderId).eq("organization_id", organizationId);
    if (pdfUpdateError) throw pdfUpdateError;
    const pdfDocument = { organization_id: order.organization_id, work_order_id: workOrderId, file_name: pdfFile.file_name || pdfName, file_url: pdfFile.file_url, file_path: pdfFile.file_id, uploaded_at: new Date().toISOString(), drive_sync_key: "pilot-generated-pdf", drive_sync_status: "succeeded", drive_sync_error: null };
    const { data: existingPdfDocument, error: existingPdfDocumentError } = await admin.from("work_order_documents").select("id").eq("work_order_id", workOrderId).eq("drive_sync_key", "pilot-generated-pdf").maybeSingle();
    if (existingPdfDocumentError) throw existingPdfDocumentError;
    const { error: pdfDocumentError } = existingPdfDocument
      ? await admin.from("work_order_documents").update(pdfDocument).eq("id", existingPdfDocument.id)
      : await admin.from("work_order_documents").insert(pdfDocument);
    if (pdfDocumentError) throw pdfDocumentError;
    metadataPersisted = true;

    const { data: documents, error: documentsError } = await admin.from("work_order_documents").select("id,organization_id,work_order_id,file_name,file_url,file_path,uploaded_at,drive_sync_key,drive_sync_status").eq("work_order_id", workOrderId).eq("organization_id", organizationId).order("uploaded_at", { ascending: true });
    if (documentsError) throw documentsError;
    const pendingDocuments = (documents || []).filter((row: any) => row.drive_sync_key !== "pilot-generated-pdf");
    for (const [index, document] of pendingDocuments.entries()) {
      assertConfiguredPilotDocument(organizationId, workOrderId, document);
      const isPrimaryDocument = document.drive_sync_key === "pending-work-order"
        || document.drive_sync_key === "pilot-reviewed-pdf"
        || (!document.drive_sync_key && index === 0);
      const targetFolderId = isPrimaryDocument
        ? currentFolder.drive_folder_id
        : (currentFolder.contractor_docs_folder_id || workOrderFolderId);
      if (isDriveUrl(document.file_url)) {
        await verifyWorkOrderDriveDocument(organizationId, document.file_url, document.file_path);
        const { error: verifiedDocumentError } = await admin.from("work_order_documents").update({ drive_sync_status: "succeeded", drive_sync_error: null }).eq("id", document.id).eq("organization_id", organizationId);
        if (verifiedDocumentError) throw verifiedDocumentError;
        continue;
      }
      const path = storagePath(document);
      if (!path) throw new Error(`Supporting document ${document.file_name || index + 1} has no storage path.`);
      const bucket = path.startsWith(`${organizationId}/`) ? ORGANIZATION_DOCUMENT_BUCKET : DOCUMENT_BUCKET;
      const downloaded = await admin.storage.from(bucket).download(path);
      if (downloaded.error || !downloaded.data) throw downloaded.error || new Error(`Supporting document ${document.file_name || index + 1} could not be downloaded.`);
      const fileName = `Supporting ${String(index + 1).padStart(2, "0")} - ${safeName(document.file_name || "document.pdf")}`;
      const mimeType = clean(document.mime_type) || (String(document.file_name || "").toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream");
      const uploaded = await uploadOrReuse(admin, organizationId, targetFolderId, isPrimaryDocument ? document.file_name || fileName : fileName, Buffer.from(await downloaded.data.arrayBuffer()), mimeType);
      const { error: documentUpdateError } = await admin.from("work_order_documents").update({ file_name: uploaded.file_name || document.file_name, file_url: uploaded.file_url, file_path: uploaded.file_id, drive_sync_status: "succeeded", drive_sync_error: null }).eq("id", document.id).eq("organization_id", organizationId);
      if (documentUpdateError) throw documentUpdateError;
    }
    supportingDocumentsFiled = true;
    const { error: successError } = await admin.from("work_orders").update({ pilot_drive_sync_status: "succeeded", pilot_drive_sync_error: null, pilot_drive_sync_completed_at: new Date().toISOString() }).eq("id", workOrderId).eq("organization_id", organizationId);
    if (successError) throw successError;
    return { status: "succeeded", pdf_filed: true, metadata_persisted: true, supporting_documents_filed: true };
  } catch (error: any) {
    const message = error?.message || "Pilot Work Order Drive sync failed.";
    await admin.from("work_orders").update({ pilot_drive_sync_status: "failed", pilot_drive_sync_error: message }).eq("id", workOrderId).eq("organization_id", organizationId);
    return {
      status: pdfFiled ? "partial" : "failed",
      error: message,
      pdf_filed: pdfFiled,
      metadata_persisted: metadataPersisted,
      supporting_documents_filed: supportingDocumentsFiled,
      retryable: true,
    };
  }
}
