import assert from "node:assert/strict";
import fs from "node:fs";
import { resolveTenantContextFromEvidence } from "../lib/tenantContextContract.ts";

const evidence = {
  userId: "user-a", roleCodes: ["member"], permissions: ["work_orders:view"],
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

for (const file of ["app/api/work-orders/register/route.ts", "app/api/work-orders/create-lookups/route.ts"]) {
  const source = fs.readFileSync(file, "utf8");
  assert.match(source, /resolveTenantContextForRequest/);
  assert.match(source, /organization_id/);
}
assert.match(fs.readFileSync("app/api/work-orders/register/route.ts", "utf8"), /loadDocumentsForPage\(admin, workOrderIds, tenant\.organizationId\)/);
assert.match(fs.readFileSync("app/api/work-orders/create-lookups/route.ts", "utf8"), /query\.eq\("organization_id", tenant\.organizationId\)/);
console.log("Stage 4B Work Order lookup tests passed.");
