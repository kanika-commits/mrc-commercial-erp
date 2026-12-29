import { beforeEach, describe, expect, it, vi } from "vitest";

const db = { from: vi.fn() };
const provider = {
  verifyExistingOrganizationRoot: vi.fn(),
  verifyOrganizationDestination: vi.fn(),
};

vi.mock("../../lib/serverPlatform.ts", () => ({
  requirePlatformOwner: vi.fn(async () => ({ user: { id: "owner" } })),
  platformAdminClient: () => db,
}));
vi.mock("../../lib/googleDriveOAuthProvider.ts", () => ({
  getGoogleDriveOAuthProvider: () => provider,
}));

const { POST } = await import("../../app/api/admin/organization-storage/picker/validate/route.ts");

function request(body) {
  return new Request("http://localhost/api/admin/organization-storage/picker/validate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Organization Drive Picker validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("validates both selected folders for the selected active organization", async () => {
    db.from.mockReturnValue({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "org-a", status: "active" }, error: null }) }) }) }) });
    provider.verifyExistingOrganizationRoot.mockResolvedValue({ rootId: "root-a", folderName: "WO & PO" });
    provider.verifyOrganizationDestination.mockResolvedValue({ destinationId: "wo-files-a" });
    const response = await POST(request({ organization_id: "org-a", access_token: "picker-token", root_id: "root-a", root_name: "WO & PO", work_orders_id: "wo-files-a" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ rootId: "root-a", rootName: "WO & PO", workOrdersId: "wo-files-a" });
    expect(provider.verifyExistingOrganizationRoot).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "org-a", accessToken: "picker-token" }));
    expect(provider.verifyOrganizationDestination).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "org-a", rootId: "root-a", destinationId: "wo-files-a", allowUnmanaged: true }));
  });

  it("rejects incomplete selections before contacting Drive", async () => {
    const response = await POST(request({ organization_id: "org-a", access_token: "picker-token" }));
    expect(response.status).toBe(400);
    expect(provider.verifyExistingOrganizationRoot).not.toHaveBeenCalled();
  });

  it("returns a safe validation error when the selected folder is inaccessible", async () => {
    db.from.mockReturnValue({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "org-a", status: "active" }, error: null }) }) }) }) });
    provider.verifyExistingOrganizationRoot.mockRejectedValue(new Error("Google folder was not found or is not accessible"));
    const response = await POST(request({ organization_id: "org-a", access_token: "picker-token", root_id: "wrong", root_name: "WO & PO", work_orders_id: "wo-files-a" }));
    expect(response.status).toBe(422);
    expect((await response.json()).error).toContain("not found");
  });
});

describe("Organization Drive Picker views", () => {
  it("enables Shared Drive selection for the root and keeps Work Order Files as a folder selection", async () => {
    const fs = await import("node:fs/promises");
    const source = await fs.readFile("app/admin/organization-storage/page.tsx", "utf8");
    const providerSource = await fs.readFile("lib/googleDriveOAuthProvider.ts", "utf8");
    expect(source).toContain(".setEnableDrives(true)");
    expect(source).not.toContain("PickerBuilder().setDeveloperKey(apiKey).setAppId(projectNumber).setOAuthToken(token).setOrigin(window.location.protocol + \"//\" + window.location.host).setEnableDrives(true)");
    expect(source).toContain(".setParent(rootId)");
    expect(source).toContain("ViewId.FOLDERS");
    expect(providerSource).toContain("supportsAllDrives=true");
    expect(providerSource).toContain("driveId");
    expect(source).toContain('scope: "https://www.googleapis.com/auth/drive.file"');
  });
});
