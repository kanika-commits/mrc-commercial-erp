import assert from "node:assert/strict";
import fs from "node:fs";
import { resolveTenantContextFromEvidence } from "../lib/tenantContextContract.ts";

const evidence = {
  userId: "user-a", roleCodes: ["member"], permissions: ["work_orders:view", "work_orders:edit"],
  organizations: [{ id: "org-a", status: "active" }, { id: "org-b", status: "active" }],
  memberships: [{ organizationId: "org-a", userId: "user-a", status: "active", type: "member", roleIds: [] }],
  assignments: [{ organizationId: "org-a", companyId: "company-a", siteId: "site-a" }],
  companies: [{ id: "company-a", organizationId: "org-a", status: "active" }],
  sites: [{ id: "site-a", organizationId: "org-a", companyId: "company-a", status: "active" }],
};
assert.equal(resolveTenantContextFromEvidence(evidence, { organizationId: "org-a", contextSource: "hostname" }).organizationId, "org-a");
assert.throws(() => resolveTenantContextFromEvidence(evidence, { organizationId: "org-b", contextSource: "hostname" }), /member/i);
assert.throws(() => resolveTenantContextFromEvidence(evidence, { organizationId: "org-a", companyId: "company-b", contextSource: "hostname" }), /company/i);
assert.throws(() => resolveTenantContextFromEvidence(evidence, { organizationId: "org-a", siteId: "site-b", contextSource: "hostname" }), /site/i);

const files = [
  "app/api/work-orders/drafts/[id]/route.ts",
  "app/api/work-orders/drafts/[id]/preview/route.ts",
  "app/api/work-orders/[id]/revisions/route.ts",
  "app/api/work-orders/[id]/revisions/[revisionId]/route.ts",
  "app/api/work-orders/[id]/revisions/[revisionId]/preview/route.ts",
];
for (const file of files) {
  const source = fs.readFileSync(file, "utf8");
  assert.match(source, /loadAuthorizedWorkOrderDraft|loadScopedPilotWorkOrder/);
  assert.match(source, /organizationId/);
}
console.log("Stage 4C Work Order boundary tests passed.");
