import { afterEach, describe, expect, it, vi } from "vitest";

process.env.GOOGLE_DRIVE_OAUTH_CLIENT_ID = "synthetic-client";
process.env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET = "synthetic-secret";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

afterEach(() => vi.unstubAllGlobals());

describe("concrete Google Drive provider", () => {
  it("exchanges and refreshes tokens without exposing credential contents", async () => {
    const requests = [];
    vi.stubGlobal("fetch", vi.fn(async (url, init = {}) => {
      requests.push({ url: String(url), init });
      return jsonResponse(requests.length === 1
        ? { access_token: "access-synthetic", refresh_token: "refresh-synthetic", expires_in: 3600 }
        : { access_token: "refreshed-synthetic", expires_in: 1800 });
    }));
    const providerModule = await import("../../lib/googleDriveOAuthProvider.ts");
    expect(providerModule.GOOGLE_DRIVE_SCOPE).toBe("https://www.googleapis.com/auth/drive");
    const provider = providerModule.getGoogleDriveOAuthProvider();
    const exchanged = await provider.exchangeAuthorizationCode({ code: "code-synthetic", redirectUri: "http://localhost/callback" });
    const refreshed = await provider.refreshAccessToken({ refreshToken: exchanged.refreshToken });
    expect(exchanged.accessToken).toBe("access-synthetic");
    expect(refreshed.accessToken).toBe("refreshed-synthetic");
    expect(requests[0].url).toBe("https://oauth2.googleapis.com/token");
    expect(String(requests[0].init.body)).toContain("grant_type=authorization_code");
    expect(String(requests[0].init.body)).toContain("client_id=synthetic-client");
    expect(String(requests[0].init.body)).not.toContain("refresh-synthetic");
  });

  it("verifies roots, descendants, and rejects a foreign parent chain", async () => {
    const calls = [];
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      calls.push(String(url));
      const value = String(url);
      if (value.includes("/files/root-a?")) return jsonResponse({ id: "root-a", name: "A Root", mimeType: "application/vnd.google-apps.folder", parents: [], appProperties: { siteqube_organization_id: "org-a", siteqube_folder_key: "organization-root" } });
      if (value.includes("/files/folder-a?")) return jsonResponse({ id: "folder-a", name: "A Folder", mimeType: "application/vnd.google-apps.folder", parents: ["root-a"], appProperties: { siteqube_organization_id: "org-a", siteqube_folder_key: "invoices" } });
      if (value.includes("/files/folder-b?")) return jsonResponse({ id: "folder-b", name: "B Folder", mimeType: "application/vnd.google-apps.folder", parents: ["root-b"] });
      if (value.includes("/files/root-b?")) return jsonResponse({ id: "root-b", name: "B Root", mimeType: "application/vnd.google-apps.folder", parents: [] });
      return jsonResponse({ error: "not found" }, 404);
    }));
    const provider = (await import("../../lib/googleDriveOAuthProvider.ts")).getGoogleDriveOAuthProvider();
    await expect(provider.verifyOrganizationRoot({ accessToken: "access-synthetic", rootId: "root-a", organizationId: "org-a" })).resolves.toMatchObject({ rootId: "root-a" });
    await expect(provider.verifyOrganizationDestination({ accessToken: "access-synthetic", rootId: "root-a", destinationId: "folder-a", organizationId: "org-a" })).resolves.toEqual({ destinationId: "folder-a" });
    await expect(provider.verifyOrganizationDestination({ accessToken: "access-synthetic", rootId: "root-a", destinationId: "folder-b", organizationId: "org-a" })).rejects.toThrow("The Google Drive destination belongs to another organization.");
    expect(calls.every((url) => url.includes("access_token") === false)).toBe(true);
  });

  it("accepts a Shared Drive root ID and keeps Work Order Files on that Drive", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      const value = String(url);
      if (value.includes("/files/0A-shared-root?")) return jsonResponse({ id: "0A-shared-root", name: "Drive", driveId: "0A-shared-root", mimeType: "application/vnd.google-apps.folder", parents: [] });
      if (value.includes("/drives/0A-shared-root?")) return jsonResponse({ id: "0A-shared-root", name: "WO & PO" });
      if (value.includes("/files/wo-files?")) return jsonResponse({ id: "wo-files", name: "Work Order Files", driveId: "drive-wo-po", mimeType: "application/vnd.google-apps.folder", parents: ["0A-shared-root"] });
      return jsonResponse({ error: "not found" }, 404);
    }));
    const provider = (await import("../../lib/googleDriveOAuthProvider.ts")).getGoogleDriveOAuthProvider();
    await expect(provider.verifyExistingOrganizationRoot({ accessToken: "access-synthetic", rootId: "0A-shared-root", organizationId: "org-a", expectedName: "WO & PO" })).resolves.toMatchObject({ rootId: "0A-shared-root", folderName: "WO & PO" });
    await expect(provider.verifyOrganizationDestination({ accessToken: "access-synthetic", rootId: "0A-shared-root", destinationId: "wo-files", organizationId: "org-a", allowUnmanaged: true })).resolves.toEqual({ destinationId: "wo-files" });
  });

  it("accepts a legacy MRC file under the verified root without appProperties", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      const value = String(url);
      if (value.includes("/files/legacy-file?")) return jsonResponse({ id: "legacy-file", name: "CRPF-GLC-120.pdf", mimeType: "application/pdf", parents: ["wo-files"] });
      if (value.includes("/files/wo-files?")) return jsonResponse({ id: "wo-files", name: "Work Order Files", mimeType: "application/vnd.google-apps.folder", parents: ["root-a"], driveId: "shared-a" });
      if (value.includes("/files/root-a?")) return jsonResponse({ id: "root-a", name: "MRC", mimeType: "application/vnd.google-apps.folder", parents: [] });
      return jsonResponse({ error: "not found" }, 404);
    }));
    const provider = (await import("../../lib/googleDriveOAuthProvider.ts")).getGoogleDriveOAuthProvider();
    await expect(provider.verifyOrganizationFile({ accessToken: "access-synthetic", rootId: "root-a", fileId: "legacy-file", organizationId: "org-mrc" })).resolves.toEqual({ fileId: "legacy-file" });
  });

  it("rejects a legacy file whose parent chain is outside the verified root", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url) => {
      const value = String(url);
      if (value.includes("/files/legacy-file?")) return jsonResponse({ id: "legacy-file", name: "foreign.pdf", mimeType: "application/pdf", parents: ["foreign-root"] });
      if (value.includes("/files/foreign-root?")) return jsonResponse({ id: "foreign-root", name: "Foreign", mimeType: "application/vnd.google-apps.folder", parents: [] });
      return jsonResponse({ error: "not found" }, 404);
    }));
    const provider = (await import("../../lib/googleDriveOAuthProvider.ts")).getGoogleDriveOAuthProvider();
    await expect(provider.verifyOrganizationFile({ accessToken: "access-synthetic", rootId: "root-a", fileId: "legacy-file", organizationId: "org-mrc" })).rejects.toThrow("outside the organization root");
  });

  it("uses authenticated Drive APIs for folder, upload, list, download, delete, and revoke", async () => {
    const requests = [];
    vi.stubGlobal("fetch", vi.fn(async (url, init = {}) => {
      requests.push({ url: String(url), init });
      const value = String(url);
      if (value.includes("upload/drive")) return jsonResponse({ id: "file-a", name: "a.pdf", webViewLink: "https://drive.invalid/a" });
      if (value.includes("alt=media")) return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      if (value.includes("/files/folder-a?") && !value.includes("q=")) return jsonResponse({ id: "folder-a", name: "A", mimeType: "application/vnd.google-apps.folder", parents: ["root-a"], appProperties: { siteqube_organization_id: "org-a", siteqube_folder_key: "invoices" } });
      if (value.includes("q=")) return jsonResponse({ files: [{ id: "file-a", name: "a.pdf", mimeType: "application/pdf", size: "3" }] });
      if (init.method === "DELETE") return new Response(null, { status: 204 });
      if (value.includes("oauth2.googleapis.com/revoke")) return new Response(null, { status: 200 });
      return jsonResponse({ id: "folder-new", name: "New Folder" });
    }));
    const provider = (await import("../../lib/googleDriveOAuthProvider.ts")).getGoogleDriveOAuthProvider();
    await provider.createFolder({ accessToken: "access-synthetic", parentFolderId: "root-a", folderName: "A", appProperties: { siteqube_organization_id: "org-a", siteqube_folder_key: "organization-root" } });
    await provider.uploadFile({ accessToken: "access-synthetic", targetFolderId: "folder-a", organizationId: "org-a", fileName: "a.pdf", mimeType: "application/pdf", base64: "AQID" });
    await provider.listFolderFiles({ accessToken: "access-synthetic", folderId: "folder-a" });
    await provider.downloadFile({ accessToken: "access-synthetic", fileId: "file-a", maxSizeBytes: 10 });
    await provider.deleteFile({ accessToken: "access-synthetic", rootId: "root-a", fileId: "file-a" }).catch(() => undefined);
    await provider.revokeCredential({ token: "access-synthetic" });
    expect(requests.length).toBeGreaterThanOrEqual(6);
    expect(requests.filter(({ init }) => String(init.headers?.authorization || "")).every(({ init }) => init.headers.authorization === "Bearer access-synthetic")).toBe(true);
    const folderRequest = requests.find(({ init }) => init.method === "POST" && String(init.body).includes("organization-root"));
    expect(JSON.parse(folderRequest.init.body).appProperties).toEqual({ siteqube_organization_id: "org-a", siteqube_folder_key: "organization-root" });
    expect(requests.some(({ url }) => url.includes("fields=files") && url.includes("appProperties"))).toBe(true);
  });
});
