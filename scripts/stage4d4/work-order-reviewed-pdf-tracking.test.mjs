import { describe, it, expect } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../../app/api/work-orders/drafts/[id]/route.ts", import.meta.url), "utf8");
const cleanup = fs.readFileSync(new URL("../../lib/disposableHrLabourCleanup.server.ts", import.meta.url), "utf8");

describe("submitted Work Order reviewed PDF tracking", () => {
  it("tracks both the reviewed document row and its storage object after submit", () => {
    expect(source).toContain('trackHrLabourRecordIfActive(result.admin, updated.organization_id, "work_order_documents", document.data.id)');
    expect(source).toContain('trackHrLabourStorageObjectIfActive(result.admin, updated.organization_id, "work-order-documents", reviewedPdfPath)');
    expect(source).toContain('.select("id").single()');
  });

  it("accepts the structured reviewed-PDF key as an exact Work Order storage shape", () => {
    expect(cleanup).toContain("structured-pilot\\/[0-9a-f-]{36}\\/reviewed-package\\.pdf");
  });
});
