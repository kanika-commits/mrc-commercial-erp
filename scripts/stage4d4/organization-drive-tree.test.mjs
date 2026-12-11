import { describe, expect, it } from "vitest";
import { ensureOrganizationDriveFolder, provisionOrganizationDriveTree } from "../../lib/organizationDrive.ts";

function providerFor(state) {
  return {
    listFolderFiles: async ({ folderId }) => ({ folderId, folderUrl: "https://drive.invalid", folderName: folderId, files: state.children.get(folderId) || [] }),
    createFolder: async ({ parentFolderId, folderName, appProperties }) => {
      const folderId = `${parentFolderId}:${appProperties.siteqube_organization_id}:${appProperties.siteqube_folder_key}`;
      const folder = { fileId: folderId, fileName: folderName, mimeType: "application/vnd.google-apps.folder", sizeBytes: 0, appProperties };
      state.children.set(parentFolderId, [...(state.children.get(parentFolderId) || []), folder]);
      return { folderId, folderName };
    },
    verifyOrganizationRoot: async ({ rootId }) => ({ rootId, destinationIds: {} }),
    verifyOrganizationDestination: async ({ destinationId }) => ({ destinationId }),
  };
}

describe("organization Drive tree provisioning", () => {
  it("creates separate app-owned trees for two organizations on one Google account and reuses them on retry", async () => {
    const state = { children: new Map() };
    const provider = providerFor(state);
    const first = await provisionOrganizationDriveTree({ organizationId: "org-a", organizationName: "A", accessToken: "access", provider });
    const second = await provisionOrganizationDriveTree({ organizationId: "org-b", organizationName: "B", accessToken: "access", provider });
    const retry = await provisionOrganizationDriveTree({ organizationId: "org-a", organizationName: "A", accessToken: "access", provider });
    expect(first.rootId).not.toBe(second.rootId);
    expect(retry).toEqual(first);
    expect(Object.keys(first.destinationIds)).toEqual(["work_orders"]);
    expect(Object.keys(second.destinationIds)).toEqual(["work_orders"]);
    expect(state.children.get("root")).toHaveLength(2);
    expect(state.children.get(first.rootId)).toHaveLength(1);
    expect(state.children.get(second.rootId)).toHaveLength(1);
    expect(state.children.get(first.rootId).map((folder) => folder.fileName)).toEqual(["Work Order Files"]);
    const workOrderFiles = state.children.get(first.rootId).find((folder) => folder.fileName === "Work Order Files");
    expect(workOrderFiles).toBeDefined();
    const workOrderId = await ensureOrganizationDriveFolder(provider, "access", "org-a", workOrderFiles.fileId, "EASTVIEW/MRC/111", "work-order:EASTVIEW/MRC/111");
    await Promise.all([
      ensureOrganizationDriveFolder(provider, "access", "org-a", workOrderId, "Contractor Docs", "work-order:EASTVIEW/MRC/111:contractor-docs"),
      ensureOrganizationDriveFolder(provider, "access", "org-a", workOrderId, "Debit Notes", "work-order:EASTVIEW/MRC/111:debit-notes"),
      ensureOrganizationDriveFolder(provider, "access", "org-a", workOrderId, "Invoices", "work-order:EASTVIEW/MRC/111:invoices"),
      ensureOrganizationDriveFolder(provider, "access", "org-a", workOrderId, "RA Bills", "work-order:EASTVIEW/MRC/111:ra-bills"),
    ]);
    expect(state.children.get(workOrderId).map((folder) => folder.fileName)).toEqual(["Contractor Docs", "Debit Notes", "Invoices", "RA Bills"]);
  });
});
