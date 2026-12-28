import { describe, expect, it } from "vitest";
import { shouldHydrateStorageDraft, storageDraftFromConfig } from "../lib/organizationStorageDraft";

describe("Organization Drive draft protection", () => {
  it("keeps a dirty draft during same-organization background refresh", () => {
    expect(shouldHydrateStorageDraft("org-a", "org-a", true)).toBe(false);
  });

  it("hydrates saved values on initial load and after a successful save", () => {
    expect(shouldHydrateStorageDraft("org-a", "", false)).toBe(true);
    expect(shouldHydrateStorageDraft("org-a", "org-a", false)).toBe(true);
    expect(storageDraftFromConfig("org-a", {
      provider: "google_drive",
      verificationStatus: "pending",
      driveRootId: "root-a",
      driveDestinationIds: { work_orders: "wo-files-a", __existing_root_name: "WO & PO" },
    })).toEqual({ organizationId: "org-a", mode: "google_drive", existingRoot: true, rootId: "root-a", rootName: "WO & PO", workOrdersParentId: "wo-files-a" });
  });

  it("does not carry a draft into another organization", () => {
    expect(shouldHydrateStorageDraft("org-b", "org-a", true)).toBe(true);
    expect(storageDraftFromConfig("org-b", { provider: "google_drive", driveRootId: "root-b", driveDestinationIds: { work_orders: "wo-files-b" } })).toMatchObject({ organizationId: "org-b", rootId: "root-b", workOrdersParentId: "wo-files-b" });
  });
});
