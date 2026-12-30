export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
export const GOOGLE_IDENTITY_SCOPES = "openid email";
export const GOOGLE_OAUTH_SCOPES = `${GOOGLE_IDENTITY_SCOPES} ${GOOGLE_DRIVE_SCOPE}`;
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const GOOGLE_DRIVE_API = "https://www.googleapis.com/drive/v3";
const GOOGLE_DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";
const MAX_ANCESTOR_DEPTH = 32;

export type VerifiedGoogleDriveAccess = {
  rootId: string;
  destinationIds: Record<string, string>;
};

export type GoogleDriveOAuthProvider = {
  exchangeAuthorizationCode(input: { code: string; redirectUri: string }): Promise<{ accessToken: string; refreshToken: string; expiresAt: string | null; grantedScope?: string }>;
  getAuthorizedIdentity(input: { accessToken: string }): Promise<{ email: string; emailVerified: boolean }>;
  refreshAccessToken(input: { refreshToken: string }): Promise<{ accessToken: string; expiresAt: string | null }>;
  verifyOrganizationRoot(input: { accessToken: string; rootId: string; organizationId: string }): Promise<VerifiedGoogleDriveAccess>;
  verifyExistingOrganizationRoot(input: { accessToken: string; rootId: string; organizationId: string; expectedName: string; expectedDriveId?: string }): Promise<{ rootId: string; folderName: string; driveId?: string }>;
  verifyOrganizationDestination(input: { accessToken: string; rootId: string; destinationId: string; organizationId: string; allowUnmanaged?: boolean; rootDriveId?: string }): Promise<{ destinationId: string }>;
  verifyOrganizationFolder(input: { accessToken: string; rootId: string; folderId: string; organizationId: string; expectedName: string; expectedKey: string }): Promise<{ folderId: string; folderName: string }>;
  verifyOrganizationFile(input: { accessToken: string; rootId: string; fileId: string; organizationId: string }): Promise<{ fileId: string }>;
  createFolder(input: { accessToken: string; parentFolderId: string; folderName: string; appProperties?: Record<string, string> }): Promise<{ folderId: string; folderName: string }>;
  uploadFile(input: { accessToken: string; targetFolderId: string; fileName: string; mimeType: string; base64: string; organizationId: string }): Promise<{ fileId: string; fileUrl: string; fileName: string }>;
  downloadFile(input: { accessToken: string; fileId: string; maxSizeBytes?: number }): Promise<{ fileId: string; fileName: string; mimeType: string; sizeBytes: number; base64: string }>;
  listFolderFiles(input: { accessToken: string; folderId: string }): Promise<{ folderId: string; folderUrl: string; folderName: string; files: Array<{ fileId: string; fileUrl: string; fileName: string; mimeType: string; sizeBytes: number; appProperties?: Record<string, string> }> }>;
  deleteFile(input: { accessToken: string; rootId: string; fileId: string }): Promise<{ fileId: string }>;
  revokeCredential(input: { token: string }): Promise<void>;
};

export function getGoogleDriveOAuthProvider(): GoogleDriveOAuthProvider {
  return googleDriveOAuthProvider;
}

function requiredConfig(name: string) {
  const value = process.env[name];
  if (!value?.trim()) throw new Error(`Missing ${name}.`);
  return value.trim();
}

export class GoogleProviderRequestError extends Error {
  readonly stage: "token_exchange" | "drive_metadata" | "drive_create_folder";
  readonly httpStatus: number;
  readonly sanitizedErrorCategory: string;

  constructor(stage: "token_exchange" | "drive_metadata" | "drive_create_folder", httpStatus: number, category: string) {
    super("Google provider request failed.");
    this.name = "GoogleProviderRequestError";
    this.stage = stage;
    this.httpStatus = httpStatus;
    this.sanitizedErrorCategory = category.replace(/[^a-z0-9_:-]/gi, "_").slice(0, 80) || "provider_error";
  }
}

async function readProviderResponse(response: Response, stage: "token_exchange" | "drive_metadata" | "drive_create_folder" = "drive_metadata") {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const category = typeof body?.error === "string" ? body.error : typeof body?.error_description === "string" ? body.error_description.split(/[.:]/, 1)[0] : "provider_error";
    throw new GoogleProviderRequestError(stage, response.status, category);
  }
  return body;
}

function expiresAtFromSeconds(expiresIn: unknown) {
  const seconds = Number(expiresIn);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(Date.now() + seconds * 1000).toISOString() : null;
}

async function tokenRequest(parameters: Record<string, string>) {
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...parameters, client_id: requiredConfig("GOOGLE_DRIVE_OAUTH_CLIENT_ID"), client_secret: requiredConfig("GOOGLE_DRIVE_OAUTH_CLIENT_SECRET") }).toString(),
  });
  return readProviderResponse(response, "token_exchange");
}

function accessHeaders(accessToken: string) {
  if (!accessToken.trim()) throw new Error("A Google access token is required.");
  return { authorization: `Bearer ${accessToken}` };
}

async function driveJson(accessToken: string, input: RequestInfo | URL, init: RequestInit = {}, stage: "drive_metadata" | "drive_create_folder" = "drive_metadata") {
  const response = await fetch(input, { ...init, headers: { ...accessHeaders(accessToken), ...(init.headers || {}) } });
  return readProviderResponse(response, stage);
}

async function fileMetadata(accessToken: string, fileId: string) {
  const id = encodeURIComponent(fileId.trim());
  try {
    return await driveJson(accessToken, `${GOOGLE_DRIVE_API}/files/${id}?fields=id,name,mimeType,parents,driveId,trashed,webViewLink,size,appProperties&supportsAllDrives=true`);
  } catch (error: any) {
    if (error?.name === "GoogleProviderRequestError") error.driveResourceId = fileId.trim();
    throw error;
  }
}

function validationFailure(message: string, predicate: string, actual: Record<string, unknown>) {
  const error: any = new Error(message);
  error.driveValidation = { predicate, actual };
  return error;
}

async function sharedDriveMetadata(accessToken: string, driveId: string) {
  const id = encodeURIComponent(driveId.trim());
  const response = await fetch(`${GOOGLE_DRIVE_API}/drives/${id}?fields=id,name` , { headers: accessHeaders(accessToken) });
  if (response.status === 404) return null;
  return readProviderResponse(response, "drive_metadata");
}

async function isDescendant(accessToken: string, rootId: string, fileId: string) {
  let current = String(fileId || "").trim();
  const root = String(rootId || "").trim();
  if (!root || !current) return false;
  for (let depth = 0; depth < MAX_ANCESTOR_DEPTH; depth += 1) {
    const metadata = await fileMetadata(accessToken, current);
    if (metadata.trashed || metadata.id !== current) return false;
    if (current === root) return true;
    // A Shared Drive's top-level root is represented by the Drive ID rather
    // than a normal folder parent. A folder returned with that driveId is
    // therefore inside the selected Shared Drive root.
    if (metadata.driveId === root && root === String(metadata.driveId || "").trim()) return true;
    const parent = Array.isArray(metadata.parents) ? metadata.parents[0] : null;
    if (!parent || parent === current) return false;
    current = parent;
  }
  return false;
}

function providerFileUrl(file: any) {
  return typeof file?.webViewLink === "string" && file.webViewLink ? file.webViewLink : `https://drive.google.com/file/d/${file.id}/view`;
}

const googleDriveOAuthProvider: GoogleDriveOAuthProvider = {
  async exchangeAuthorizationCode({ code, redirectUri }) {
    if (!code.trim() || !redirectUri.trim()) throw new Error("Google authorization code and redirect URI are required.");
    const body = await tokenRequest({ code, redirect_uri: redirectUri, grant_type: "authorization_code" });
    if (typeof body?.access_token !== "string" || typeof body?.refresh_token !== "string") throw new Error("Google did not return a refreshable credential.");
    return { accessToken: body.access_token, refreshToken: body.refresh_token, expiresAt: expiresAtFromSeconds(body.expires_in), grantedScope: typeof body.scope === "string" ? body.scope : "" };
  },

  async getAuthorizedIdentity({ accessToken }) {
    const body = await driveJson(accessToken, "https://openidconnect.googleapis.com/v1/userinfo?fields=email,email_verified");
    if (typeof body?.email !== "string" || body.email_verified !== true) throw new Error("Google did not provide a verified account email.");
    return { email: body.email.toLowerCase(), emailVerified: true };
  },

  async refreshAccessToken({ refreshToken }) {
    if (!refreshToken.trim()) throw new Error("A Google refresh token is required.");
    const body = await tokenRequest({ refresh_token: refreshToken, grant_type: "refresh_token" });
    if (typeof body?.access_token !== "string") throw new Error("Google did not return a refreshed access token.");
    return { accessToken: body.access_token, expiresAt: expiresAtFromSeconds(body.expires_in) };
  },

  async verifyOrganizationRoot({ accessToken, rootId, organizationId }) {
    const root = await fileMetadata(accessToken, rootId);
    if (root.id !== rootId || root.trashed || root.mimeType !== FOLDER_MIME_TYPE || root.appProperties?.siteqube_organization_id !== organizationId || root.appProperties?.siteqube_folder_key !== "organization-root") throw new Error("The Google Drive root is not a verified SiteQube folder for this organization.");
    return { rootId, destinationIds: {} };
  },

  async verifyExistingOrganizationRoot({ accessToken, rootId, organizationId, expectedName, expectedDriveId }) {
    const normalizedRootId = rootId.trim();
    // Picker returns the Shared Drive ID for ViewId.DRIVES. A Shared Drive is
    // not a Drive file, so files.get(sharedDriveId) returns 404 even when the
    // consenting account can access it. Validate it through drives.get first;
    // ordinary folder IDs continue through the files.get path below.
    const root = await fileMetadata(accessToken, normalizedRootId);
    const isSharedDriveRootIdentity = root.id === normalizedRootId && root.driveId === normalizedRootId;
    if (isSharedDriveRootIdentity) {
      const drive = await sharedDriveMetadata(accessToken, normalizedRootId);
      if (!drive) throw validationFailure("The selected Shared Drive could not be verified for this organization.", "shared_drive_not_accessible", { id: root.id || null, driveId: root.driveId || null, name: root.name || null, mimeType: root.mimeType || null, expectedName, trashed: Boolean(root.trashed) });
      if (drive.name !== expectedName) throw validationFailure("The selected Shared Drive name does not match the configured root.", "root_name_mismatch", { id: root.id || null, driveId: root.driveId || null, fileName: root.name || null, sharedDriveName: drive.name || null, expectedName, mimeType: root.mimeType || null, parents: Array.isArray(root.parents) ? root.parents : [], trashed: Boolean(root.trashed) });
      if (root.trashed) throw validationFailure("The selected Shared Drive root is trashed.", "root_trashed", { id: root.id || null, driveId: root.driveId || null, sharedDriveName: drive.name || null });
      return { rootId: normalizedRootId, folderName: expectedName, driveId: normalizedRootId };
    }
    const isSharedDriveRoot = root.id === normalizedRootId && Boolean(root.driveId) && root.name === expectedName && root.mimeType !== FOLDER_MIME_TYPE;
    const isOrdinaryFolderRoot = root.id === normalizedRootId && root.mimeType === FOLDER_MIME_TYPE;
    if (!isSharedDriveRoot && !isOrdinaryFolderRoot) throw validationFailure("The selected Google Drive root could not be verified for this organization.", "root_type_or_identity", { id: root.id || null, name: root.name || null, mimeType: root.mimeType || null, driveId: root.driveId || null, parents: Array.isArray(root.parents) ? root.parents : [], trashed: Boolean(root.trashed) });
    if (root.trashed) throw validationFailure("The selected Google Drive root could not be verified for this organization.", "root_trashed", { id: root.id || null, name: root.name || null, mimeType: root.mimeType || null, driveId: root.driveId || null, parents: Array.isArray(root.parents) ? root.parents : [], trashed: true });
    if (root.name !== expectedName) throw validationFailure("The selected Google Drive root could not be verified for this organization.", "root_name_mismatch", { id: root.id || null, name: root.name || null, expectedName, mimeType: root.mimeType || null, driveId: root.driveId || null, parents: Array.isArray(root.parents) ? root.parents : [], trashed: Boolean(root.trashed) });
    if (root.appProperties?.siteqube_organization_id && root.appProperties.siteqube_organization_id !== organizationId) throw validationFailure("The selected Google Drive root belongs to another organization.", "root_organization_mismatch", { id: root.id || null, driveId: root.driveId || null, organizationId: root.appProperties.siteqube_organization_id });
    if (expectedDriveId && root.driveId !== expectedDriveId) throw validationFailure("The selected root folder is not inside the selected Shared Drive.", "root_drive_mismatch", { id: root.id || null, driveId: root.driveId || null, expectedDriveId });
    return { rootId: normalizedRootId, folderName: root.name, driveId: root.driveId || undefined };
  },

  async verifyOrganizationDestination({ accessToken, rootId, destinationId, organizationId, allowUnmanaged = false, rootDriveId }) {
    const destination = await fileMetadata(accessToken, destinationId);
    const isRoot = destinationId === rootId;
    const rootMetadata = isRoot ? destination : await fileMetadata(accessToken, rootId);
    const selectedDriveId = rootDriveId || (rootMetadata.mimeType !== FOLDER_MIME_TYPE ? rootMetadata.driveId : undefined);
    const sharedDriveRoot = Boolean(selectedDriveId) && destination.driveId === selectedDriveId;
    const underRoot = isRoot || sharedDriveRoot || (await isDescendant(accessToken, rootId, destinationId));
    if (destination.mimeType !== FOLDER_MIME_TYPE) throw validationFailure("The Google Drive destination is outside the organization root.", "destination_not_folder", { id: destination.id || null, name: destination.name || null, mimeType: destination.mimeType || null, driveId: destination.driveId || null, parents: Array.isArray(destination.parents) ? destination.parents : [], trashed: Boolean(destination.trashed) });
    if (!allowUnmanaged && destination.appProperties?.siteqube_organization_id !== organizationId) throw validationFailure("The Google Drive destination belongs to another organization.", "destination_organization_mismatch", { id: destination.id || null, driveId: destination.driveId || null, organizationId: destination.appProperties?.siteqube_organization_id || null });
    if (!underRoot) throw validationFailure("The Google Drive destination is outside the organization root.", "destination_not_under_root", { id: destination.id || null, driveId: destination.driveId || null, rootId, rootDriveId: selectedDriveId || null, parents: Array.isArray(destination.parents) ? destination.parents : [] });
    return { destinationId };
  },

  async verifyOrganizationFolder({ accessToken, rootId, folderId, organizationId, expectedName, expectedKey }) {
    const folder = await fileMetadata(accessToken, folderId);
    if (folder.id !== folderId || folder.trashed || folder.mimeType !== FOLDER_MIME_TYPE || folder.name !== expectedName || folder.appProperties?.siteqube_organization_id !== organizationId || folder.appProperties?.siteqube_folder_key !== expectedKey || !(await isDescendant(accessToken, rootId, folderId))) {
      throw new Error("The Google Drive Work Order folder is not a verified descendant for this organization.");
    }
    return { folderId, folderName: folder.name };
  },

  async verifyOrganizationFile({ accessToken, rootId, fileId, organizationId }) {
    const file = await fileMetadata(accessToken, fileId);
    // Legacy MRC files may predate SiteQube appProperties. The verified root
    // ancestry remains the tenant boundary for those stored mappings. An
    // explicit conflicting marker still fails closed.
    if (file.appProperties?.siteqube_organization_id && file.appProperties.siteqube_organization_id !== organizationId) throw new Error("The Google Drive file belongs to another organization.");
    if (!(await isDescendant(accessToken, rootId, fileId))) throw new Error("The Google Drive file is outside the organization root.");
    return { fileId };
  },

  async createFolder({ accessToken, parentFolderId, folderName, appProperties }) {
    const body = await driveJson(accessToken, `${GOOGLE_DRIVE_API}/files?fields=id,name&supportsAllDrives=true`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: folderName, mimeType: FOLDER_MIME_TYPE, parents: [parentFolderId], ...(appProperties ? { appProperties } : {}) }) }, "drive_create_folder");
    if (typeof body?.id !== "string") throw new Error("Google Drive did not return the created folder ID.");
    return { folderId: body.id, folderName: body.name || folderName };
  },

  async uploadFile({ accessToken, targetFolderId, fileName, mimeType, base64, organizationId }) {
    const boundary = `siteqube_${crypto.randomUUID()}`;
    const metadata = JSON.stringify({ name: fileName, parents: [targetFolderId], appProperties: { siteqube_organization_id: organizationId } });
    const bytes = Buffer.from(base64, "base64");
    const prefix = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
    const suffix = `\r\n--${boundary}--`;
    const body = Buffer.concat([Buffer.from(prefix), bytes, Buffer.from(suffix)]);
    const response = await fetch(`${GOOGLE_DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,mimeType,size,webViewLink&supportsAllDrives=true`, { method: "POST", headers: { ...accessHeaders(accessToken), "content-type": `multipart/related; boundary=${boundary}` }, body });
    const file = await readProviderResponse(response);
    if (typeof file?.id !== "string") throw new Error("Google Drive did not return the uploaded file ID.");
    return { fileId: file.id, fileUrl: providerFileUrl(file), fileName: file.name || fileName };
  },

  async downloadFile({ accessToken, fileId, maxSizeBytes }) {
    const metadata = await fileMetadata(accessToken, fileId);
    const response = await fetch(`${GOOGLE_DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, { headers: accessHeaders(accessToken) });
    if (!response.ok) await readProviderResponse(response);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (maxSizeBytes && bytes.byteLength > maxSizeBytes) throw new Error("The Google Drive file exceeds the permitted size.");
    return { fileId, fileName: metadata.name || fileId, mimeType: metadata.mimeType || "application/octet-stream", sizeBytes: bytes.byteLength, base64: bytes.toString("base64") };
  },

  async listFolderFiles({ accessToken, folderId }) {
    const query = encodeURIComponent(`'${folderId.replace(/'/g, "\\'")}' in parents and trashed = false`);
    const body = await driveJson(accessToken, `${GOOGLE_DRIVE_API}/files?q=${query}&pageSize=1000&orderBy=name&fields=files(id,name,mimeType,size,webViewLink,appProperties)&supportsAllDrives=true`);
    const files = Array.isArray(body?.files) ? body.files : [];
    return { folderId, folderUrl: `https://drive.google.com/drive/folders/${folderId}`, folderName: folderId, files: files.map((file: any) => ({ fileId: file.id, fileUrl: providerFileUrl(file), fileName: file.name || file.id, mimeType: file.mimeType || "application/octet-stream", sizeBytes: Number(file.size || 0), appProperties: file.appProperties || {} })) };
  },

  async deleteFile({ accessToken, rootId, fileId }) {
    if (!(await isDescendant(accessToken, rootId, fileId))) throw new Error("The Google Drive file is outside the organization root.");
    const response = await fetch(`${GOOGLE_DRIVE_API}/files/${encodeURIComponent(fileId)}?supportsAllDrives=true`, { method: "DELETE", headers: accessHeaders(accessToken) });
    if (!response.ok) await readProviderResponse(response);
    return { fileId };
  },

  async revokeCredential({ token }) {
    if (!token.trim()) throw new Error("A Google token is required for revocation.");
    const response = await fetch(`${GOOGLE_REVOKE_ENDPOINT}?token=${encodeURIComponent(token)}`, { method: "POST" });
    if (!response.ok) await readProviderResponse(response);
  },
};
