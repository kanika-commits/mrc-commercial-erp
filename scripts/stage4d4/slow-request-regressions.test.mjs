import { describe, expect, it } from "vitest";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");

describe("slow request failure contracts", () => {
  it("runs notification lifecycle checks in parallel without dropping tenant filters", () => {
    const source = read("../../app/api/notifications/route.ts");
    expect(source).toContain("const states = await Promise.all(");
    expect(source).toContain('.eq("organization_id", organizationId)');
    expect(source).toContain("notificationLifecycle(admin, notification, organizationId)");
  });

  it("treats an absent optional labour policy relation as unavailable configuration", () => {
    const source = read("../../app/api/labour/_shared.ts");
    expect(source).toContain('"PGRST205"');
    expect(source).toContain("isOptionalAttendancePolicyMissing");
    expect(source).toContain("policiesResult.error && !isOptionalAttendancePolicyMissing");
  });

  it("does not reload the full account context after tenant session verification", () => {
    const source = read("../../app/api/auth/session/_shared.ts");
    expect(source).toContain("resolveTenantContextForRequest");
    expect(source).toContain("tenant.membershipStatus");
    expect(source).toContain("doubled the session request's");
    expect(source).not.toContain("loadActiveAccountContext");
  });

  it("contains notification polling failures without changing API authorization responses", () => {
    const source = read("../../components/NotificationCenter.tsx");
    expect(source).toContain("notification feed unavailable");
    expect(source).toContain("catch (error)");
    expect(source).toContain("if (!response.ok) return;");
  });
});
