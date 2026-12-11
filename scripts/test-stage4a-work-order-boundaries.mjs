import assert from "node:assert/strict";
import fs from "node:fs";
import { resolveTenantContextFromEvidence } from "../lib/tenantContextContract.ts";

const base = {
  userId: "user-a",
  roleCodes: ["member"],
  permissions: ["work_orders:view"],
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }],
  memberships: [{ organizationId: "org-a", userId: "user-a", status: "active", type: "member", roleIds: [] }],
  assignments: [{ organizationId: "org-a", companyId: "company-a", siteId: "site-a" }],
  companies: [{ id: "company-a", organizationId: "org-a", status: "active" }],
  sites: [{ id: "site-a", organizationId: "org-a", companyId: "company-a", status: "active" }],
};

const context = resolveTenantContextFromEvidence(base, { organizationId: "org-a", contextSource: "hostname" });
assert.equal(context.organizationId, "org-a");
assert.throws(() => resolveTenantContextFromEvidence(base, { organizationId: "org-b", contextSource: "hostname" }), /member/i);
assert.throws(() => resolveTenantContextFromEvidence(base, { organizationId: "org-a", companyId: "company-b", contextSource: "hostname" }), /company/i);
assert.throws(() => resolveTenantContextFromEvidence(base, { organizationId: "org-a", siteId: "site-b", contextSource: "hostname" }), /site/i);

for (const file of [
  "app/api/work-orders/[id]/details/route.ts",
  "app/api/work-orders/[id]/generated-pdf/route.ts",
  "app/api/work-orders/documents/route.ts",
]) {
  const source = fs.readFileSync(file, "utf8");
  assert.match(source, /resolveTenantContextForRequest/);
  assert.match(source, /organization_id/);
}

console.log("Stage 4A Work Order boundary tests passed.");
