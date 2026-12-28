import { describe, expect, it } from "vitest";
import { assertCloneExistingRootOrganization, provisionExistingOrganizationDriveTree } from "../../lib/organizationDrive.ts";

function providerFor(state) {
  return {
    verifyExistingOrganizationRoot: async ({ rootId, organizationId, expectedName }) => {
      const root = state.roots.get(rootId);
      if (!root || root.name !== expectedName || (root.organizationId && root.organizationId !== organizationId) || (root.environment && root.environment !== "clone")) throw new Error("Wrong or inaccessible folder");
      return { rootId, folderName: root.name };
    },
    listFolderFiles: async ({ folderId }) => ({ folderId, folderUrl: "https://drive.invalid", folderName: folderId, files: state.children.get(folderId) || [] }),
    createFolder: async ({ parentFolderId, folderName, appProperties }) => {
      const folderId = `${parentFolderId}:${folderName}`;
      const folder = { fileId: folderId, fileName: folderName, mimeType: "application/vnd.google-apps.folder", sizeBytes: 0, appProperties };
      state.children.set(parentFolderId, [...(state.children.get(parentFolderId) || []), folder]);
      return { folderId, folderName };
    },
    verifyOrganizationDestination: async ({ destinationId }) => ({ destinationId }),
  };
}

describe("existing clone Drive root setup", () => {
  it("rejects a wrong organization before setup", () => {
    expect(() => assertCloneExistingRootOrganization("g-org", "mrc-org")).toThrow("different clone organization");
  });

  it("keeps setup scoped to the supplied organization", async () => {
    const state = { roots: new Map([["root", { name: "SiteQube Clone Test - MRCG" }]]), children: new Map() };
    await expect(provisionExistingOrganizationDriveTree({ organizationId: "mrc", rootId: "root", rootName: "SiteQube Clone Test - MRCG", accessToken: "access", destinationIds: { work_orders: "work-orders" }, provider: providerFor(state) })).resolves.toMatchObject({ rootId: "root", destinationIds: { work_orders: "work-orders" } });
  });

  it("rejects an inaccessible or incorrectly named folder and a Production root", async () => {
    const state = { roots: new Map([["root", { name: "Other Folder" }], ["conflict", { name: "SiteQube Clone Test - MRCG", organizationId: "other-org" }], ["production", { name: "SiteQube Clone Test - MRCG", environment: "production" }]]), children: new Map() };
    const provider = providerFor(state);
    await expect(provisionExistingOrganizationDriveTree({ organizationId: "mrc", rootId: "root", rootName: "SiteQube Clone Test - MRCG", accessToken: "access", destinationIds: { work_orders: "work-orders" }, provider })).rejects.toThrow("Wrong or inaccessible folder");
    await expect(provisionExistingOrganizationDriveTree({ organizationId: "mrc", rootId: "conflict", rootName: "SiteQube Clone Test - MRCG", accessToken: "access", provider })).rejects.toThrow("Wrong or inaccessible folder");
    await expect(provisionExistingOrganizationDriveTree({ organizationId: "mrc", rootId: "production", rootName: "SiteQube Clone Test - MRCG", accessToken: "access", provider })).rejects.toThrow("Wrong or inaccessible folder");
  });

  it("creates all standard folders once and reuses them idempotently", async () => {
    const state = { roots: new Map([["root", { name: "SiteQube Clone Test - MRCG" }]]), children: new Map() };
    const provider = providerFor(state);
    const first = await provisionExistingOrganizationDriveTree({ organizationId: "mrc", rootId: "root", rootName: "SiteQube Clone Test - MRCG", accessToken: "access", destinationIds: { work_orders: "work-orders" }, provider });
    const second = await provisionExistingOrganizationDriveTree({ organizationId: "mrc", rootId: "root", rootName: "SiteQube Clone Test - MRCG", accessToken: "access", destinationIds: { work_orders: "work-orders" }, provider });
    expect(second).toEqual(first);
    expect(state.children.get("root") || []).toHaveLength(0);
  });
});
