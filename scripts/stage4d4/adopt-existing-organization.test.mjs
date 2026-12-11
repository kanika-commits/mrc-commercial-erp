import assert from "node:assert/strict";
import fs from "node:fs";
import { adoptExistingOrganization, ExistingOrganizationAdoptionError } from "../../lib/adoptExistingOrganization.ts";
import { describe, it, expect } from "vitest";

const orgId = "3b65abde-9f9f-4f1b-bd40-fa261a76920b";
const org = { id: orgId, name: "Synthetic G", code: "G", status: "active" };
const domain = { organization_id: orgId, hostname: "g.synthetic.test", status: "active" };

describe("existing organization adoption", () => {
  it("preserves the existing organization ID and performs no mutation", () => {
    const adopted = adoptExistingOrganization({ organizationId: orgId, hostname: "G.SYNTHETIC.TEST:443", organizations: [org], domains: [domain] });
    assert.deepEqual(adopted, { id: orgId, name: "Synthetic G", code: "G", hostname: "g.synthetic.test" });
  });

  it("fails closed for a mismatched hostname and unknown organization", () => {
    expect(() => adoptExistingOrganization({ organizationId: orgId, hostname: "h.synthetic.test", organizations: [org], domains: [domain] })).toThrowError(ExistingOrganizationAdoptionError);
    expect(() => adoptExistingOrganization({ organizationId: orgId, hostname: "g.synthetic.test", organizations: [{ ...org, id: "3b65abde-9f9f-4f1b-bd40-fa261a769201" }], domains: [domain] })).toThrowError(ExistingOrganizationAdoptionError);
  });

  it("contains no provisioning or mutation path", () => {
    const route = fs.readFileSync(new URL("../../app/api/admin/adopt-organization/route.ts", import.meta.url), "utf8");
    expect(route).toMatch(/from\("organizations"\)/);
    expect(route).toMatch(/from\("organization_domains"\)/);
    expect(route).not.toMatch(/provision_organization_control_plane|\.insert\(|\.upsert\(|\.update\(|\.delete\(/);
    expect(route).toMatch(/memberships: 0/);
    expect(route).toMatch(/assignments: 0/);
  });
});
