import { describe, expect, it } from "vitest";
import { resolveWorkOrderDriveRouting } from "../../lib/organizationDriveRouting.ts";

const verifiedConfig = (overrides = {}) => ({
  organization_id: "org-a",
  provider: "siteqube_drive",
  secret_ref: "vault://test-only/org-a",
  drive_root_id: "test-root-a",
  drive_destination_ids: { work_orders: "test-work-orders-a" },
  verification_status: "verified",
  verified_at: "2026-12-02T00:00:00Z",
  ...overrides,
});
const workOrder = (overrides = {}) => ({ id: "wo-a", organization_id: "org-a", ...overrides });

describe("tenant-aware Work Order Drive routing", () => {
  it("uses the separate test root and server-resolved Work Order destination", () => {
    expect(resolveWorkOrderDriveRouting({
      tenantOrganizationId: "org-a",
      workOrder: workOrder(),
      storageConfig: verifiedConfig(),
    })).toMatchObject({
      organizationId: "org-a",
      workOrderId: "wo-a",
      rootId: "test-root-a",
      workOrdersParentId: "test-work-orders-a",
    });
  });

  it("rejects a Work Order from another organization", () => {
    expect(() => resolveWorkOrderDriveRouting({
      tenantOrganizationId: "org-a",
      workOrder: workOrder({ organization_id: "org-b" }),
      storageConfig: verifiedConfig(),
    })).toThrow(/outside the authorized organization/i);
  });

  it("rejects a missing, pending, or foreign storage mapping", () => {
    for (const storageConfig of [
      null,
      verifiedConfig({ verification_status: "pending", verified_at: null }),
      verifiedConfig({ organization_id: "org-b" }),
      verifiedConfig({ drive_root_id: null }),
      verifiedConfig({ drive_destination_ids: {} }),
    ]) {
      expect(() => resolveWorkOrderDriveRouting({ tenantOrganizationId: "org-a", workOrder: workOrder(), storageConfig })).toThrow();
    }
  });

  it("rejects a stored folder whose Work Order or organization does not match", () => {
    expect(() => resolveWorkOrderDriveRouting({
      tenantOrganizationId: "org-a",
      workOrder: workOrder(),
      storageConfig: verifiedConfig(),
      storedFolder: { work_order_id: "wo-b", organization_id: "org-a", drive_folder_id: "folder-b" },
    })).toThrow(/outside the authorized organization/i);
    expect(() => resolveWorkOrderDriveRouting({
      tenantOrganizationId: "org-a",
      workOrder: workOrder(),
      storageConfig: verifiedConfig(),
      storedFolder: { work_order_id: "wo-a", organization_id: "org-b", drive_folder_id: "folder-b" },
    })).toThrow(/outside the authorized organization/i);
  });
});
