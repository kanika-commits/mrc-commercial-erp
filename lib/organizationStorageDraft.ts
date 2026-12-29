export type StorageDraft = {
  organizationId: string;
  mode: string;
  existingRoot: boolean;
  rootId: string;
  rootName: string;
  sharedDriveId: string;
  workOrdersParentId: string;
};

export function shouldHydrateStorageDraft(
  selectedOrganizationId: string,
  draftOrganizationId: string,
  draftDirty: boolean,
) {
  return Boolean(selectedOrganizationId) && !(draftDirty && draftOrganizationId === selectedOrganizationId);
}

export function storageDraftFromConfig(organizationId: string, storage: any): StorageDraft {
  const destinations = storage?.driveDestinationIds || {};
  return {
    organizationId,
    mode: storage?.provider || "google_drive",
    rootId: storage?.driveRootId || "",
    rootName: destinations.__existing_root_name || "",
    sharedDriveId: destinations.__shared_drive_id || "",
    workOrdersParentId: destinations.work_orders || "",
    existingRoot: storage?.provider === "google_drive" && storage?.verificationStatus === "pending" && Boolean(storage?.driveRootId) && Boolean(destinations.work_orders),
  };
}
