import type { OrganizationStorageConfig } from "@/lib/platformOrganizationStorage";
import { assertVerifiedStorageConfig, loadOrganizationStorageConfig } from "@/lib/platformOrganizationStorage";
import { platformAdminClient } from "@/lib/serverPlatform";
import { getGoogleDriveOAuthProvider } from "@/lib/googleDriveOAuthProvider";
import { getServerCredentialVault } from "@/lib/serverCredentialVault";

export type OrganizationDriveDestination = "root" | "work_orders" | "invoices" | "ra_bills" | "debit_notes" | "contractor_docs";

export const ORGANIZATION_DRIVE_DESTINATIONS = {
  work_orders: "Work Order Files",
} as const;

export const EXISTING_ROOT_DRIVE_DESTINATIONS = {
  work_orders: "Work Order Files",
  ra_bills: "RA Bills",
  invoices: "Invoices",
  debit_notes: "Debit Notes",
  contractor_docs: "Contractor Docs",
} as const;

export function assertCloneExistingRootOrganization(organizationId: string, configuredOrganizationId: string) {
  if (String(organizationId || "").trim() !== String(configuredOrganizationId || "").trim()) throw new Error("The existing Drive root is configured for a different clone organization.");
  return organizationId;
}

export type VerifiedOrganizationDriveContext = {
  organizationId: string;
  config: OrganizationStorageConfig;
};

export type OrganizationDriveAdapterContract = {
  upload(input: { destination: OrganizationDriveDestination; fileName: string; mimeType: string; base64: string }): Promise<unknown>;
  download(input: { fileId: string; maxSizeBytes?: number }): Promise<unknown>;
  list(input: { destination: OrganizationDriveDestination }): Promise<unknown>;
};

export function requireVerifiedOrganizationDrive(config: OrganizationStorageConfig | null, organizationId: string): VerifiedOrganizationDriveContext {
  if (!organizationId.trim()) throw new Error("A verified organization is required for Google Drive access.");
  const verified = assertVerifiedStorageConfig(config);
  if (verified.organization_id !== organizationId || !["google_drive", "siteqube_drive"].includes(verified.provider)) {
    throw new Error("Google Drive configuration is outside the authorized organization.");
  }
  if (!verified.secret_ref || !verified.drive_root_id) throw new Error("Organization Google Drive configuration is incomplete.");
  return { organizationId, config: verified };
}

export function requireOrganizationDriveDestination(context: VerifiedOrganizationDriveContext, destination: OrganizationDriveDestination) {
  const destinationId = destination === "root" ? context.config.drive_root_id : context.config.drive_destination_ids?.[destination];
  if (!destinationId) throw new Error(`No verified Google Drive destination is configured for ${destination}.`);
  return { organizationId: context.organizationId, destination, destinationId } as const;
}

export function assertOrganizationDriveDestination(context: VerifiedOrganizationDriveContext, organizationId: string, destinationId: string) {
  if (context.organizationId !== organizationId) throw new Error("Google Drive organization context mismatch.");
  const configured = [context.config.drive_root_id, ...Object.values(context.config.drive_destination_ids || {})];
  if (!configured.includes(destinationId)) throw new Error("The Google Drive destination is not configured for this organization.");
  return destinationId;
}

export async function loadVerifiedOrganizationDriveOperations(organizationId: string) {
  const normalizedOrganizationId = String(organizationId || "").trim();
  if (!normalizedOrganizationId) throw new Error("A verified organization is required for Google Drive access.");
  const admin = platformAdminClient();
  const config = await loadOrganizationStorageConfig(admin, normalizedOrganizationId);
  const context = requireVerifiedOrganizationDrive(config, normalizedOrganizationId);
  const provider = getGoogleDriveOAuthProvider();
  const vault = getServerCredentialVault();
  let credential = await vault.loadGoogleOAuthCredential(context.config.secret_ref!, normalizedOrganizationId);
  if (!credential?.accessToken) throw new Error("The organization Drive credential is unavailable.");
  if (credential.expiresAt && Date.parse(credential.expiresAt) <= Date.now()) {
    if (!credential.refreshToken) throw new Error("The organization Drive credential has expired and cannot be refreshed.");
    const refreshed = await provider.refreshAccessToken({ refreshToken: credential.refreshToken });
    credential = { ...credential, accessToken: refreshed.accessToken, expiresAt: refreshed.expiresAt };
    await vault.updateGoogleOAuthCredential(context.config.secret_ref!, normalizedOrganizationId, credential);
  }
  return { organizationId: normalizedOrganizationId, config: context.config, accessToken: credential.accessToken, provider };
}

export async function verifyOrganizationDriveDestination(organizationId: string, destinationId: string) {
  const drive = await loadVerifiedOrganizationDriveOperations(organizationId);
  if (!String(destinationId || "").trim()) throw new Error("A verified Google Drive destination is required.");
  const verified = await drive.provider.verifyOrganizationDestination({ accessToken: drive.accessToken, rootId: drive.config.drive_root_id!, destinationId, organizationId });
  if (verified.destinationId !== destinationId) throw new Error("Google Drive destination verification did not match the configured organization.");
  return drive;
}

function folderProperties(organizationId: string, key: string) {
  return { siteqube_organization_id: organizationId, siteqube_folder_key: key };
}

export async function ensureOrganizationDriveFolder(provider: ReturnType<typeof getGoogleDriveOAuthProvider>, accessToken: string, organizationId: string, parentFolderId: string, folderName: string, key: string) {
  const listing = await provider.listFolderFiles({ accessToken, folderId: parentFolderId });
  const existing = listing.files.find((file) => file.mimeType === "application/vnd.google-apps.folder" && file.appProperties?.siteqube_organization_id === organizationId && file.appProperties?.siteqube_folder_key === key);
  if (existing) return existing.fileId;
  const created = await provider.createFolder({ accessToken, parentFolderId, folderName, appProperties: folderProperties(organizationId, key) });
  return created.folderId;
}

export async function provisionOrganizationDriveTree(input: { organizationId: string; organizationName: string; accessToken: string; provider?: ReturnType<typeof getGoogleDriveOAuthProvider> }) {
  const organizationId = String(input.organizationId || "").trim();
  if (!organizationId || !input.accessToken?.trim()) throw new Error("Organization and Google access token are required.");
  const provider = input.provider || getGoogleDriveOAuthProvider();
  const rootName = `SiteQube - ${input.organizationName.trim() || organizationId}`;
  const rootId = await ensureOrganizationDriveFolder(provider, input.accessToken, organizationId, "root", rootName, "organization-root");
  const root = await provider.verifyOrganizationRoot({ accessToken: input.accessToken, rootId, organizationId });
  if (root.rootId !== rootId) throw new Error("The created organization Drive root could not be verified.");
  const destinationIds: Record<string, string> = {};
  // Only the Work Order Files root is provisioned at organization setup.
  // Invoice, RA Bill, Debit Note, and Contractor Docs folders are created
  // beneath the approved Work Order by createWorkOrderDriveFolder().
  for (const [key, folderName] of Object.entries(ORGANIZATION_DRIVE_DESTINATIONS)) {
    const destinationId = await ensureOrganizationDriveFolder(provider, input.accessToken, organizationId, rootId, folderName, key);
    const verified = await provider.verifyOrganizationDestination({ accessToken: input.accessToken, rootId, destinationId, organizationId });
    if (verified.destinationId !== destinationId) throw new Error(`The ${key} Drive destination could not be verified.`);
    destinationIds[key] = destinationId;
  }
  return { rootId, destinationIds };
}

export async function provisionExistingOrganizationDriveTree(input: { organizationId: string; rootId: string; rootName: string; accessToken: string; destinationIds: Record<string, string>; provider?: ReturnType<typeof getGoogleDriveOAuthProvider> }) {
  const organizationId = String(input.organizationId || "").trim();
  const rootId = String(input.rootId || "").trim();
  if (!organizationId || !rootId || !input.accessToken?.trim()) throw new Error("Organization, existing Drive root, and Google access token are required.");
  const provider = input.provider || getGoogleDriveOAuthProvider();
  let root;
  try {
    root = await provider.verifyExistingOrganizationRoot({ accessToken: input.accessToken, rootId, organizationId, expectedName: input.rootName, expectedDriveId: input.destinationIds?.__shared_drive_id });
  } catch (error: any) {
    error.driveCheck = "root";
    throw error;
  }
  if (root.rootId !== rootId || root.folderName !== input.rootName) throw new Error("The selected Google Drive root did not match the clone configuration.");
  const destinationIds: Record<string, string> = {};
  for (const [key] of Object.entries({ work_orders: EXISTING_ROOT_DRIVE_DESTINATIONS.work_orders })) {
    const destinationId = String(input.destinationIds?.[key] || "").trim();
    if (!destinationId) throw new Error(`An explicit existing folder ID is required for ${key}.`);
    let verified;
    try {
      verified = await provider.verifyOrganizationDestination({ accessToken: input.accessToken, rootId, destinationId, organizationId, allowUnmanaged: true, rootDriveId: root.driveId });
    } catch (error: any) {
      error.driveCheck = key;
      throw error;
    }
    if (verified.destinationId !== destinationId) throw new Error(`The ${key} Drive destination could not be verified.`);
    destinationIds[key] = destinationId;
  }
  if (root.driveId) destinationIds.__shared_drive_id = root.driveId;
  return { rootId, destinationIds };
}
