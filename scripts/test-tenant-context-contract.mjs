import assert from "node:assert/strict";
import { resolveTenantContextFromEvidence, TenantContextError } from "../lib/tenantContextContract.ts";

const org = (id, status = "active", slug = id) => ({ id, status, slug });
const base = (overrides = {}) => ({
  userId: "user-1",
  roleCodes: ["super_admin"],
  permissions: [],
  organizations: [org("org-a"), org("org-b")],
  memberships: [{ userId: "user-1", organizationId: "org-a", status: "active", type: "admin" }],
  assignments: [{ organizationId: "org-a", companyId: "company-a", siteId: "site-a" }],
  companies: [{ id: "company-a", organizationId: "org-a", status: "active" }],
  sites: [{ id: "site-a", organizationId: "org-a", companyId: "company-a", status: "active" }],
  enabledModules: ["work_orders"],
  ...overrides,
});
const options = { contextSource: "selection" };
const throws = (fn, code) => assert.throws(fn, (error) => error instanceof TenantContextError && error.code === code);

throws(() => resolveTenantContextFromEvidence(base({ organizations: [] }), options), "MISSING_ORGANIZATION");
throws(() => resolveTenantContextFromEvidence(base(), options), "AMBIGUOUS_ORGANIZATION");
throws(() => resolveTenantContextFromEvidence(base({ organizations: [org("org-a", "inactive")] }), { ...options, organizationId: "org-a" }), "INACTIVE_ORGANIZATION");
throws(() => resolveTenantContextFromEvidence(base({ memberships: [] }), { ...options, organizationId: "org-a" }), "MEMBERSHIP_MISMATCH");
throws(() => resolveTenantContextFromEvidence(base(), { ...options, organizationId: "org-a", companyId: "company-b" }), "COMPANY_MISMATCH");
throws(() => resolveTenantContextFromEvidence(base(), { ...options, organizationId: "org-a", siteId: "site-b" }), "SITE_MISMATCH");

const selected = resolveTenantContextFromEvidence(base(), { ...options, organizationId: "org-a", companyId: "company-a", siteId: "site-a" });
assert.equal(selected.organizationId, "org-a");
assert.equal(selected.scope, "organization");
assert.equal(selected.isPlatformOwner, false);

const platform = resolveTenantContextFromEvidence(base({ roleCodes: ["platform_owner"], memberships: [] }), { contextSource: "job", allowPlatformOwnerCrossTenant: true });
assert.equal(platform.organizationId, null);
assert.equal(platform.scope, "platform");
assert.equal(platform.isPlatformOwner, true);

const platformTarget = resolveTenantContextFromEvidence(base({ roleCodes: ["platform_owner"], memberships: [] }), { ...options, organizationId: "org-b", companyId: null, siteId: null });
assert.equal(platformTarget.organizationId, "org-b");
assert.equal(platformTarget.isPlatformOwner, true);

throws(() => resolveTenantContextFromEvidence(base({ roleCodes: ["platform_owner"], memberships: [] }), options), "AMBIGUOUS_ORGANIZATION");

console.log("Tenant context contract tests passed.");
