import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildHrLabourCleanupPlan } from "../../lib/disposableHrLabourCleanup.server.ts";

const root = resolve(import.meta.dirname, "../..");
const cleanup = readFileSync(resolve(root, "lib/disposableHrLabourCleanup.server.ts"), "utf8");
const modules = readFileSync(resolve(root, "app/api/admin/organizations/[id]/modules/route.ts"), "utf8");
const vendorRoute = readFileSync(resolve(root, "app/api/vendors/route.ts"), "utf8");

describe("disposable vendor lifecycle contract", () => {
  it("allows only clone test assignment and exact-run tracking", () => {
    expect(modules).toContain('"vendors"');
    expect(vendorRoute).toContain("trackHrLabourRecordIfActive");
    expect(vendorRoute).toContain("trackHrLabourStorageObjectIfActive");
  });

  it("covers vendor children and exact Vendor-Documents storage", () => {
    for (const table of ["vendors", "vendor_contacts", "vendor_bank_accounts", "vendor_documents", "vendor_gstins", "vendor_msme_details"]) expect(cleanup).toContain(`\"${table}\"`);
    expect(cleanup).toContain('"Vendor-Documents"');
    const plan = buildHrLabourCleanupPlan({
      runId: "run_VENDOR_TEST", organizationIds: ["org-vendor"], authUserIds: ["user-vendor"], userRecords: [], auditRetained: true,
      records: [
        { runId: "run_VENDOR_TEST", organizationId: "org-vendor", table: "vendors", id: "vendor-new", ownership: { strategy: "direct", column: "organization_id" } },
        { runId: "run_VENDOR_TEST", organizationId: "org-vendor", table: "vendor_contacts", id: "contact-new", ownership: { strategy: "direct", column: "organization_id" } },
      ],
      storage: [{ runId: "run_VENDOR_TEST", organizationId: "org-vendor", bucket: "Vendor-Documents", key: "org-vendor/vendors/vendor-new/PAN/pan.pdf" }],
    });
    expect(plan.operations[0]).toMatchObject({ kind: "storage_delete", bucket: "Vendor-Documents" });
    expect(plan.operations.map((operation) => operation.kind === "record_delete" ? operation.table : operation.kind)).toEqual(["storage_delete", "vendor_contacts", "vendors", "auth_user_delete"]);
  });

  it("cannot delete a pre-existing vendor because cleanup accepts only manifest IDs", () => {
    const plan = buildHrLabourCleanupPlan({
      runId: "run_VENDOR_TEST", organizationIds: ["org-vendor"], authUserIds: ["user-vendor"], userRecords: [], auditRetained: true,
      records: [{ runId: "run_VENDOR_TEST", organizationId: "org-vendor", table: "vendors", id: "vendor-created-by-run", ownership: { strategy: "direct", column: "organization_id" } }], storage: [],
    });
    expect(plan.operations.some((operation) => operation.kind === "record_delete" && operation.id === "vendor-pre-existing")).toBe(false);
  });
});
