import assert from "node:assert/strict";
import { normalizeTrustedHost, resolveTenantHost, trustedRequestHost, TenantHostError } from "../lib/tenantHostname.ts";

const domains = [
  { hostname: "localhost", organizationId: "local-test", status: "active", slug: "local-test" },
  { hostname: "mrc.siteqube.com", organizationId: "mrc", status: "active", slug: "mrc" },
  { hostname: "mukti.siteqube.com", organizationId: "mukti", status: "active", slug: "mukti" },
  { hostname: "inactive.siteqube.com", organizationId: "inactive", status: "disabled" },
];
const organizations = [
  { id: "local-test", name: "SiteQube Local Test", status: "active" },
  { id: "mrc", name: "MRC Group", status: "active" },
  { id: "mukti", name: "MUKTI", status: "active" },
  { id: "inactive", name: "Inactive", status: "active" },
];
const throws = (fn, code) => assert.throws(fn, (error) => error instanceof TenantHostError && error.code === code);

assert.equal(normalizeTrustedHost("MRC.SITEQUBE.COM"), "mrc.siteqube.com");
assert.equal(normalizeTrustedHost("mrc.siteqube.com:443"), "mrc.siteqube.com");
assert.equal(normalizeTrustedHost("mrc.siteqube.com."), "mrc.siteqube.com");
assert.equal(normalizeTrustedHost("localhost:3000"), "localhost");
assert.equal(resolveTenantHost("localhost:3000", domains, organizations).organizationId, "local-test");
assert.equal(resolveTenantHost("localhost:3000", domains, organizations).organizationSlug, "local-test");
assert.equal(resolveTenantHost("mrc.siteqube.com", domains, organizations).organizationId, "mrc");
assert.equal(resolveTenantHost("mukti.siteqube.com", domains, organizations).organizationId, "mukti");
throws(() => resolveTenantHost("unknown.siteqube.com", domains, organizations), "UNKNOWN_HOST");
throws(() => resolveTenantHost("h.siteqube.com", domains, organizations), "UNKNOWN_HOST");
throws(() => resolveTenantHost("mrc.siteqube.com.evil.example", domains, organizations), "UNKNOWN_HOST");
throws(() => resolveTenantHost("inactive.siteqube.com", domains, organizations), "INACTIVE_HOST");
throws(() => normalizeTrustedHost("https://mrc.siteqube.com"), "MALFORMED_HOST");
throws(() => normalizeTrustedHost("mrc.siteqube.com, evil.example"), "MALFORMED_HOST");
assert.equal(trustedRequestHost(new Request("http://localhost:3000", { headers: { host: "localhost:3000", "x-forwarded-host": "evil.example" } })), "localhost");
throws(() => resolveTenantHost(
  trustedRequestHost(new Request("http://unknown.example.test", { headers: { host: "unknown.example.test", "x-forwarded-host": "localhost:3000" } })),
  domains,
  organizations,
), "UNKNOWN_HOST");
throws(() => trustedRequestHost(new Request("http://localhost:3000", { headers: { "x-forwarded-host": "localhost:3000" } })), "MALFORMED_HOST");
throws(() => resolveTenantHost("mrc.siteqube.com", [...domains, { ...domains[1] }], organizations), "AMBIGUOUS_HOST");
throws(() => resolveTenantHost("inactive.siteqube.com", domains, organizations.map((org) => org.id === "inactive" ? { ...org, status: "inactive" } : org)), "INACTIVE_HOST");

console.log("Tenant hostname tests passed.");
