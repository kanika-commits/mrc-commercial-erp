import { describe, expect, it } from "vitest";
import fs from "node:fs";

const root = new URL("../..", import.meta.url);
const route = fs.readFileSync(new URL("app/api/admin/disposable-hr-labour-tests/g-run-recovery-dry-run/route.ts", root), "utf8");
const control = fs.readFileSync(new URL("app/organizations/[id]/OrganizationDetailClient.tsx", root), "utf8");

describe("G disposable-run recovery dry run", () => {
  it("is Platform Owner-only, read-only, and exact-G scoped", () => {
    expect(route).toContain("requirePlatformOwner");
    expect(route).toContain("d680fe7c-091f-4c3a-aa3f-4a1dd6afa145");
    expect(route).toContain("read_only: true");
    expect(route).not.toContain(".insert(");
    expect(route).not.toContain(".update(");
    expect(route).not.toContain(".delete(");
  });

  it("reports split registries, marker mismatches, records/files, and conflicts", () => {
    expect(route).toContain("run_RUNTIME_PAIR_20261202");
    expect(route).toContain("run_RUNTIME_E2E_G_20261204_1045");
    expect(route).toContain("markerMatches");
    expect(route).toContain("hrLabourParent");
    expect(route).toContain("procurementParent");
    expect(route).toContain("hrLabourRecords");
    expect(route).toContain("procurementRecords");
    expect(route).toContain("hrLabourFiles");
    expect(route).toContain("procurementFiles");
    expect(route).toContain("Procurement parent-run registration is missing");
  });

  it("preserves the canary and fails closed for transition", () => {
    expect(route).toContain("1ef78f2c-84f3-4b90-bf64-bd2564f32c0a");
    expect(route).toContain("transitionAllowed");
    expect(route).toContain("Exact ownership, dependency, exclusion");
  });

  it("routes the UI control through the authenticated app helper", () => {
    expect(control).toContain("async function inspectGRunRecovery()");
    expect(control).toContain("apiFetch(`/api/admin/disposable-hr-labour-tests/g-run-recovery-dry-run?");
    expect(control).not.toContain("window.fetch");
  });
});
