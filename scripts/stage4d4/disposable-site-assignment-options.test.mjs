import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const route = readFileSync(new URL("../../app/api/admin/disposable-hr-labour-tests/route.ts", import.meta.url), "utf8");
const client = readFileSync(new URL("../../app/organizations/[id]/OrganizationDetailClient.tsx", import.meta.url), "utf8");

describe("Runtime G tracked site assignment", () => {
  it("requires explicit user and validates the selected Runtime test profile", () => {
    expect(route).toContain('if (!requestedAuthUserId) return NextResponse.json({ error: "An explicit test user is required." }');
    expect(route).toContain('!/^(runtime|siteqube\\.runtime)\\./i.test');
    expect(route).toContain('eq("id", authUserId)');
  });

  it("loads active runs, active sites, and eligible users instead of fixed IDs", () => {
    expect(route).toContain('eq("status", "active")');
    expect(route).toContain('select("id,site_name,site_code,company_id,status")');
    expect(client).toContain("Choose tracked site assignment");
    expect(client).toContain("Confirm tracked assignment");
    const assignmentSection = client.slice(client.indexOf("async function loadAssignmentOptions"), client.indexOf("async function cleanupHrLabourDisposableTest"));
    expect(assignmentSection).not.toContain("run_RUNTIME_PAIR_20261202");
  });
});
