import { describe, expect, it } from "vitest";
import fs from "node:fs";

const source = fs.readFileSync(new URL("../../app/api/reports/run/route.ts", import.meta.url), "utf8");

describe("report tenant assignment scope", () => {
  it("loads company/site assignments for the trusted organization only", () => {
    expect(source).toContain("async function loadActorAssignments(admin: ReturnType<typeof adminClient>, userId: string, organizationId: string)");
    expect(source).toContain('.eq("organization_id", organizationId)');
    expect(source).toContain("loadActorAssignments(admin, auth.user.id, tenant.organizationId)");
  });
});
