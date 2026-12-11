import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { providerCalls: [], configs: new Map(), vaultError: null, providerError: null };
const provider = {
  verifyOrganizationDestination: vi.fn(async ({ destinationId }) => { if (state.providerError) throw new Error(state.providerError); state.providerCalls.push(["destination", destinationId]); return { destinationId }; }),
  verifyOrganizationFile: vi.fn(async ({ fileId }) => { if (state.providerError) throw new Error(state.providerError); state.providerCalls.push(["file", fileId]); return { fileId }; }),
  uploadFile: vi.fn(async ({ targetFolderId, fileName }) => { state.providerCalls.push(["upload", targetFolderId]); return { fileId: "drive-a-file", fileUrl: "https://drive.invalid/a", fileName }; }),
  downloadFile: vi.fn(async ({ fileId }) => { state.providerCalls.push(["download", fileId]); return { fileId, fileName: "a.pdf", mimeType: "application/pdf", sizeBytes: 3, base64: "YWJj" }; }),
  createFolder: vi.fn(async ({ parentFolderId, folderName }) => ({ folderId: `${parentFolderId}/${folderName}`, folderName })),
  listFolderFiles: vi.fn(async ({ folderId }) => ({ folderId, folderUrl: "https://drive.invalid/f", folderName: "A", files: [] })),
  deleteFile: vi.fn(async ({ fileId }) => ({ fileId })),
};

function query(table) {
  let rows = table === "organization_storage_configurations" ? [...state.configs.values()] : [];
  const q = { select() { return q; }, eq(key, value) { rows = rows.filter((row) => row[key] === value); return q; }, maybeSingle() { return Promise.resolve({ data: rows[0] || null, error: null }); } };
  return q;
}

const admin = { from: query };
vi.mock("@/lib/serverPlatform", () => ({ platformAdminClient: () => admin }));
vi.mock("@/lib/serverCredentialVault", () => ({ getServerCredentialVault: () => ({ loadGoogleOAuthCredential: vi.fn(async () => { if (state.vaultError) throw new Error(state.vaultError); return { accessToken: "opaque-access", refreshToken: "opaque-refresh", expiresAt: null }; }) }) }));
vi.mock("@/lib/googleDriveOAuthProvider", () => ({ getGoogleDriveOAuthProvider: () => provider }));

beforeEach(() => {
  state.providerCalls = [];
  state.vaultError = null;
  state.providerError = null;
  state.configs = new Map([[
    "org-a",
    { organization_id: "org-a", provider: "google_drive", secret_ref: "vault://org-a", drive_root_id: "root-a", drive_destination_ids: { invoices: "folder-a" }, verification_status: "verified", verified_at: "2026-11-26T00:00:00Z" },
  ]]);
  vi.clearAllMocks();
});

describe("organization-aware Drive adapter", () => {
  it("uploads only after verifying the selected organization destination", async () => {
    const { uploadDriveFile } = await import("../../src/lib/googleDrive.ts");
    const result = await uploadDriveFile({ organizationId: "org-a", targetFolderId: "folder-a", fileName: "a.pdf", mimeType: "application/pdf", base64: "YWJj" });
    expect(result.file_id).toBe("drive-a-file");
    expect(state.providerCalls).toEqual([["destination", "folder-a"], ["upload", "folder-a"]]);
  });

  it("rejects absent or foreign configuration before provider calls", async () => {
    const { uploadDriveFile } = await import("../../src/lib/googleDrive.ts");
    await expect(uploadDriveFile({ organizationId: "org-b", targetFolderId: "folder-a", fileName: "b.pdf", mimeType: "application/pdf", base64: "YWJj" })).rejects.toThrow(/not verified|configuration/i);
    expect(state.providerCalls).toEqual([]);
  });

  it("verifies file ownership before downloading", async () => {
    const { downloadDriveFile } = await import("../../src/lib/googleDrive.ts");
    const result = await downloadDriveFile({ organizationId: "org-a", fileId: "file-a", maxSizeBytes: 10 });
    expect(result.file_id).toBe("file-a");
    expect(state.providerCalls).toEqual([["file", "file-a"], ["download", "file-a"]]);
  });

  it("fails before provider calls when the vault cannot load the organization credential", async () => {
    state.vaultError = "vault unavailable";
    const { uploadDriveFile } = await import("../../src/lib/googleDrive.ts");
    await expect(uploadDriveFile({ organizationId: "org-a", targetFolderId: "folder-a", fileName: "a.pdf", mimeType: "application/pdf", base64: "YWJj" })).rejects.toThrow("vault unavailable");
    expect(state.providerCalls).toEqual([]);
  });

  it("fails closed for pending or revoked organization configuration", async () => {
    const { uploadDriveFile } = await import("../../src/lib/googleDrive.ts");
    state.configs.set("org-a", { organization_id: "org-a", provider: "google_drive", secret_ref: "vault://org-a", drive_root_id: "root-a", drive_destination_ids: { invoices: "folder-a" }, verification_status: "pending", verified_at: null });
    await expect(uploadDriveFile({ organizationId: "org-a", targetFolderId: "folder-a", fileName: "a.pdf", mimeType: "application/pdf", base64: "YWJj" })).rejects.toThrow(/not verified/i);
    state.configs.set("org-a", { organization_id: "org-a", provider: "google_drive", secret_ref: "vault://org-a", drive_root_id: "root-a", drive_destination_ids: { invoices: "folder-a" }, verification_status: "failed", verified_at: null });
    await expect(uploadDriveFile({ organizationId: "org-a", targetFolderId: "folder-a", fileName: "a.pdf", mimeType: "application/pdf", base64: "YWJj" })).rejects.toThrow(/not verified/i);
    expect(state.providerCalls).toEqual([]);
  });

  it("does not complete a destination operation after provider verification fails", async () => {
    state.providerError = "provider unavailable";
    const { uploadDriveFile } = await import("../../src/lib/googleDrive.ts");
    await expect(uploadDriveFile({ organizationId: "org-a", targetFolderId: "folder-a", fileName: "a.pdf", mimeType: "application/pdf", base64: "YWJj" })).rejects.toThrow("provider unavailable");
    expect(state.providerCalls).toEqual([]);
    expect(provider.uploadFile).not.toHaveBeenCalled();
  });
});
