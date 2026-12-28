export type WorkOrderDriveFolderResponse = {
  success: boolean;
  folder_id: string;
  folder_name: string;
  ra_bills_folder_id: string;
  invoices_folder_id: string;
  debit_notes_folder_id: string;
  contractor_docs_folder_id: string;
  work_order_file_id?: string;
  work_order_file_url?: string;
  work_order_file_name?: string;
};

type WorkOrderDriveFileInput = {
  fileName: string;
  mimeType: string;
  base64: string;
};

export type DriveFileUploadResponse = {
  success: boolean;
  file_id: string;
  file_url: string;
  file_name: string;
};

export type DriveSubfolderResponse = {
  success: boolean;
  folder_id: string;
  folder_name: string;
};

export type DriveFileDownloadResponse = {
  success: boolean;
  file_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  base64: string;
};

export type DriveFolderFile = {
  file_id: string;
  file_url: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
};

export type DriveFolderListResponse = {
  success: boolean;
  folder_id: string;
  folder_url: string;
  folder_name: string;
  files: DriveFolderFile[];
};

type DriveFileUploadInput = {
  targetFolderId: string;
  fileName: string;
  mimeType: string;
  base64: string;
  organizationId: string;
};

type DriveSubfolderInput = {
  parentFolderId: string;
  folderName: string;
  organizationId: string;
};

type DriveFileDownloadInput = {
  fileId: string;
  maxSizeBytes?: number;
  organizationId: string;
};

type DriveFolderListInput = {
  folderId: string;
  organizationId: string;
};

import { ensureOrganizationDriveFolder, loadVerifiedOrganizationDriveOperations } from "@/lib/organizationDrive";
import { workOrderDriveFolderName, workOrderDrivePath } from "@/lib/workOrderDriveSerial.server";

async function tenantDriveDestination(organizationId: string, destinationId: string) {
  const drive = await loadVerifiedOrganizationDriveOperations(organizationId);
  if (!String(destinationId || "").trim()) throw new Error("A verified Google Drive destination is required.");
  const verified = await drive.provider.verifyOrganizationDestination({ accessToken: drive.accessToken, rootId: drive.config.drive_root_id!, destinationId, organizationId });
  if (verified.destinationId !== destinationId) throw new Error("Google Drive destination verification did not match the organization root.");
  return drive;
}

export async function createWorkOrderDriveFolder(
  _serialNo: number,
  siteCode: string,
  companyCode: string,
  woNumber: string,
  organizationId: string,
  workOrderFile?: WorkOrderDriveFileInput,
): Promise<WorkOrderDriveFolderResponse> {
  if (!organizationId.trim()) throw new Error("Organization Drive context is required.");
  const drive = await loadVerifiedOrganizationDriveOperations(organizationId);
  const root = drive.config.drive_root_id!;
  const rootCheck = await drive.provider.verifyOrganizationRoot({ accessToken: drive.accessToken, rootId: root, organizationId });
  if (rootCheck.rootId !== root) throw new Error("The organization Drive root could not be verified.");
  const workOrdersParent = drive.config.drive_destination_ids?.work_orders;
  if (!workOrdersParent) throw new Error("The organization Work Order Files Drive destination is not configured.");
  const parentCheck = await drive.provider.verifyOrganizationDestination({ accessToken: drive.accessToken, rootId: root, destinationId: workOrdersParent, organizationId });
  if (parentCheck.destinationId !== workOrdersParent) throw new Error("The organization Work Order Files Drive destination could not be verified.");
  const folderName = workOrderDrivePath(_serialNo, siteCode, companyCode, woNumber);
  const folderId = await ensureOrganizationDriveFolder(drive.provider, drive.accessToken, organizationId, workOrdersParent, folderName, `work-order:${woNumber}`);
  const folder = { folderId, folderName };
  await drive.provider.verifyOrganizationFolder({ accessToken: drive.accessToken, rootId: root, folderId, organizationId, expectedName: folderName, expectedKey: `work-order:${woNumber}` });
  const [raBills, invoices, debitNotes, contractorDocs] = await Promise.all([
    ensureOrganizationDriveFolder(drive.provider, drive.accessToken, organizationId, folder.folderId, "RA Bills", `work-order:${woNumber}:ra-bills`).then((id) => ({ folderId: id, folderName: "RA Bills" })),
    ensureOrganizationDriveFolder(drive.provider, drive.accessToken, organizationId, folder.folderId, "Invoices", `work-order:${woNumber}:invoices`).then((id) => ({ folderId: id, folderName: "Invoices" })),
    ensureOrganizationDriveFolder(drive.provider, drive.accessToken, organizationId, folder.folderId, "Debit Notes", `work-order:${woNumber}:debit-notes`).then((id) => ({ folderId: id, folderName: "Debit Notes" })),
    ensureOrganizationDriveFolder(drive.provider, drive.accessToken, organizationId, folder.folderId, "Contractor Docs", `work-order:${woNumber}:contractor-docs`).then((id) => ({ folderId: id, folderName: "Contractor Docs" })),
  ]);
  await Promise.all([
    drive.provider.verifyOrganizationFolder({ accessToken: drive.accessToken, rootId: root, folderId: raBills.folderId, organizationId, expectedName: "RA Bills", expectedKey: `work-order:${woNumber}:ra-bills` }),
    drive.provider.verifyOrganizationFolder({ accessToken: drive.accessToken, rootId: root, folderId: invoices.folderId, organizationId, expectedName: "Invoices", expectedKey: `work-order:${woNumber}:invoices` }),
    drive.provider.verifyOrganizationFolder({ accessToken: drive.accessToken, rootId: root, folderId: debitNotes.folderId, organizationId, expectedName: "Debit Notes", expectedKey: `work-order:${woNumber}:debit-notes` }),
    drive.provider.verifyOrganizationFolder({ accessToken: drive.accessToken, rootId: root, folderId: contractorDocs.folderId, organizationId, expectedName: "Contractor Docs", expectedKey: `work-order:${woNumber}:contractor-docs` }),
  ]);
  let uploaded: { fileId: string; fileUrl: string; fileName: string } | undefined;
  if (workOrderFile) uploaded = await drive.provider.uploadFile({ accessToken: drive.accessToken, targetFolderId: folder.folderId, organizationId, ...workOrderFile });
  return { success: true, folder_id: folder.folderId, folder_name: folderName, ra_bills_folder_id: raBills.folderId, invoices_folder_id: invoices.folderId, debit_notes_folder_id: debitNotes.folderId, contractor_docs_folder_id: contractorDocs.folderId, work_order_file_id: uploaded?.fileId, work_order_file_url: uploaded?.fileUrl, work_order_file_name: uploaded?.fileName };
}

export async function uploadDriveFile(input: DriveFileUploadInput) {
  if (!input.organizationId.trim()) throw new Error("Organization Drive context is required.");
  const drive = await tenantDriveDestination(input.organizationId, input.targetFolderId);
  const uploaded = await drive.provider.uploadFile({ accessToken: drive.accessToken, targetFolderId: input.targetFolderId, organizationId: input.organizationId, fileName: input.fileName, mimeType: input.mimeType, base64: input.base64 });
  return { success: true, file_id: uploaded.fileId, file_url: uploaded.fileUrl, file_name: uploaded.fileName } as DriveFileUploadResponse;
}

export async function createDriveSubfolder(input: DriveSubfolderInput) {
  if (!input.organizationId.trim()) throw new Error("Organization Drive context is required.");
  const drive = await tenantDriveDestination(input.organizationId, input.parentFolderId);
  const folder = await drive.provider.createFolder({
    accessToken: drive.accessToken,
    parentFolderId: input.parentFolderId,
    folderName: input.folderName,
    appProperties: { siteqube_organization_id: input.organizationId },
  });
  return { success: true, folder_id: folder.folderId, folder_name: folder.folderName } as DriveSubfolderResponse;
}

export async function downloadDriveFile(input: DriveFileDownloadInput) {
  if (!input.organizationId.trim()) throw new Error("Organization Drive context is required.");
  const drive = await loadVerifiedOrganizationDriveOperations(input.organizationId);
  const verified = await drive.provider.verifyOrganizationFile({ accessToken: drive.accessToken, rootId: drive.config.drive_root_id!, fileId: input.fileId, organizationId: input.organizationId });
  if (verified.fileId !== input.fileId) throw new Error("The Drive file is outside the verified organization root.");
  const file = await drive.provider.downloadFile({ accessToken: drive.accessToken, fileId: input.fileId, maxSizeBytes: input.maxSizeBytes });
  return { success: true, file_id: file.fileId, file_name: file.fileName, mime_type: file.mimeType, size_bytes: file.sizeBytes, base64: file.base64 } as DriveFileDownloadResponse;
}

export function extractGoogleDriveFolderId(value: unknown) {
  const text = String(value || "").trim();
  if (!text) return "";
  const patterns = [
    /drive\.google\.com\/drive\/folders\/([A-Za-z0-9_-]+)/i,
    /drive\.google\.com\/folderview\?id=([A-Za-z0-9_-]+)/i,
    /[?&]id=([A-Za-z0-9_-]+)/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1];
  }
  return /^[A-Za-z0-9_-]{10,}$/.test(text) ? text : "";
}

export function extractGoogleDriveFileId(value: unknown) {
  const text = String(value || "").trim();
  if (!text) return "";

  try {
    const url = new URL(text);
    const host = url.hostname.toLowerCase();
    if (!host.endsWith("google.com") && !host.endsWith("googleusercontent.com")) return "";
    const pathMatch = url.pathname.match(/\/(?:file\/d|document\/d|spreadsheets\/d|presentation\/d)\/([^/?#]+)/i);
    const id = pathMatch?.[1] || url.searchParams.get("id") || "";
    return /^[A-Za-z0-9_-]{10,}$/.test(id) ? id : "";
  } catch {
    const pathMatch = text.match(/(?:file\/d\/|[?&]id=)([A-Za-z0-9_-]{10,})/);
    return pathMatch?.[1] || "";
  }
}

export function googleDriveFolderUrl(folderId: string) {
  return `https://drive.google.com/drive/folders/${folderId}`;
}

export function googleDriveFileUrl(fileId: string) {
  return `https://drive.google.com/file/d/${fileId}/view`;
}

export async function listDriveFolderFiles(input: DriveFolderListInput) {
  if (!input.organizationId.trim()) throw new Error("Organization Drive context is required.");
  const drive = await tenantDriveDestination(input.organizationId, input.folderId);
  const folder = await drive.provider.listFolderFiles({ accessToken: drive.accessToken, folderId: input.folderId });
  return { success: true, folder_id: folder.folderId, folder_url: folder.folderUrl, folder_name: folder.folderName, files: folder.files.map((file) => ({ file_id: file.fileId, file_url: file.fileUrl, file_name: file.fileName, mime_type: file.mimeType, size_bytes: file.sizeBytes })) } as DriveFolderListResponse;
}
