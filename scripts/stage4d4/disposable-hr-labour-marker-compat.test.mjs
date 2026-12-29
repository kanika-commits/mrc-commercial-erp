import { describe, expect, it, vi } from "vitest";

vi.mock("../../lib/disposableHrLabourUserTracking.server.ts", () => ({
  deleteDisposableUserRecords: vi.fn(),
  loadDisposableUserRecords: vi.fn(),
}));

const { trackHrLabourRecordIfActive, trackHrLabourStorageObjectIfActive } = await import("../../lib/disposableHrLabourCleanup.server.ts");

function adminFor(markerResult, recordResult = { error: null }) {
  const calls = [];
  const query = {
    select() { return this; },
    eq() { return this; },
    maybeSingle: async () => markerResult,
    upsert: async (payload) => { calls.push({ op: "upsert", payload }); return recordResult; },
    insert: async (payload) => { calls.push({ op: "insert", payload }); return recordResult; },
  };
  return { calls, from: (table) => { calls.push({ op: "from", table }); return query; } };
}

describe("disposable HR/Labour marker compatibility", () => {
  it("allows ordinary MRC storage tracking when the marker column is absent", async () => {
    const admin = adminFor({ data: null, error: { code: "42703", message: "column organizations.is_disposable_test does not exist" } });
    await expect(trackHrLabourStorageObjectIfActive(admin, "mrc", "labour-documents", "mrc/worker/file.pdf")).resolves.toBeUndefined();
    expect(admin.calls.some((call) => call.op === "upsert")).toBe(false);
  });

  it("does not track a normal organization when marker tracking is installed", async () => {
    const admin = adminFor({ data: { is_disposable_test: false, disposable_test_run_id: null, disposable_test_status: null }, error: null });
    await expect(trackHrLabourStorageObjectIfActive(admin, "org-a", "labour-documents", "org-a/worker/file.pdf")).resolves.toBeUndefined();
    expect(admin.calls.some((call) => call.op === "upsert")).toBe(false);
  });

  it("records storage and rows for an active disposable organization", async () => {
    const admin = adminFor({ data: { is_disposable_test: true, disposable_test_run_id: "run_HR", disposable_test_status: "active" }, error: null });
    await trackHrLabourStorageObjectIfActive(admin, "org-test", "labour-documents", "org-test/worker/file.pdf");
    expect(admin.calls.some((call) => call.op === "insert")).toBe(true);
    const rowAdmin = adminFor({ data: { is_disposable_test: true, disposable_test_run_id: "run_HR", disposable_test_status: "active" }, error: null });
    await trackHrLabourRecordIfActive(rowAdmin, "org-test", "labour_documents", "doc-1");
    expect(rowAdmin.calls.some((call) => call.op === "upsert")).toBe(true);
  });

  it("fails closed for genuine marker query errors", async () => {
    const admin = adminFor({ data: null, error: { code: "42501", message: "permission denied" } });
    await expect(trackHrLabourStorageObjectIfActive(admin, "org-a", "labour-documents", "org-a/worker/file.pdf")).rejects.toThrow("permission denied");
    await expect(trackHrLabourRecordIfActive(admin, "org-a", "labour_documents", "doc-1")).rejects.toThrow("permission denied");
  });
});
