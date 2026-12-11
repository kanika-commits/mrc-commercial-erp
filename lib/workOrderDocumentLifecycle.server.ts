import crypto from "node:crypto";
import { optimizeUploadFile } from "@/lib/fileOptimization";
import { extractGoogleDriveFileId } from "@/src/lib/googleDrive";
import { loadVerifiedOrganizationDriveOperations } from "@/lib/organizationDrive";

export const WORK_ORDER_DOCUMENT_BUCKET = "work-order-documents";

export type PendingWorkOrderDocument = {
  fileName: string;
  filePath: string;
  mimeType: string;
};

function safeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_") || "work-order-document";
}

export function pendingWorkOrderDocumentPath(
  organizationId: string,
  workOrderId: string,
  fileName: string,
) {
  return `pending/${organizationId}/${workOrderId}/${crypto.randomUUID()}-${safeFileName(fileName)}`;
}

export async function uploadPendingWorkOrderDocument(
  admin: any,
  organizationId: string,
  workOrderId: string,
  file: File,
): Promise<PendingWorkOrderDocument> {
  const optimized = await optimizeUploadFile(
    Buffer.from(await file.arrayBuffer()),
    file.type || "application/octet-stream",
    file.name,
  );
  const filePath = pendingWorkOrderDocumentPath(organizationId, workOrderId, optimized.fileName);
  const { error } = await admin.storage
    .from(WORK_ORDER_DOCUMENT_BUCKET)
    .upload(filePath, optimized.buffer, {
      contentType: optimized.mimeType,
      upsert: false,
    });
  if (error) throw error;
  return { fileName: optimized.fileName, filePath, mimeType: optimized.mimeType };
}

export async function removeWorkOrderStorageObjects(admin: any, paths: string[]) {
  const uniquePaths = Array.from(new Set(paths.map((path) => String(path || "").trim()).filter(Boolean)));
  if (!uniquePaths.length) return;
  const { error } = await admin.storage.from(WORK_ORDER_DOCUMENT_BUCKET).remove(uniquePaths);
  if (error) throw error;
}

export async function verifyWorkOrderDriveDocument(
  organizationId: string,
  fileUrl: unknown,
  filePath?: unknown,
) {
  const fileId = extractGoogleDriveFileId(fileUrl) || extractGoogleDriveFileId(filePath);
  if (!fileId) throw new Error("The stored Work Order Drive file could not be identified.");
  const drive = await loadVerifiedOrganizationDriveOperations(organizationId);
  const verified = await drive.provider.verifyOrganizationFile({
    accessToken: drive.accessToken,
    rootId: drive.config.drive_root_id!,
    fileId,
    organizationId,
  });
  if (verified.fileId !== fileId) throw new Error("The Work Order Drive file is outside the organization root.");
  return fileId;
}
