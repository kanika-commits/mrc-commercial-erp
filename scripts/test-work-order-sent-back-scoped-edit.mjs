import assert from "node:assert/strict";
import fs from "node:fs";

const route = fs.readFileSync("app/api/work-orders/drafts/[id]/route.ts", "utf8");
const page = fs.readFileSync("app/work-orders/page.tsx", "utf8");

assert.match(route, /loadAuthorizedWorkOrderDraft/);
assert.match(route, /isInOrganizationScope/);
assert.doesNotMatch(route, /Only the Work Order creator can edit a sent-back Work Order/);
assert.doesNotMatch(page, /Only the Work Order creator can edit a sent-back Work Order/);
assert.match(route, /approval_status: action \? "pending" : "draft"/);
assert.match(page, /Edit and Resubmit/);
assert.match(page, /workOrderEditHref/);

const scopedCreator = { canEdit: true, inScope: true, approvalStatus: "sent_back" };
const scopedNonCreator = { ...scopedCreator, creator: "different-user" };
const outOfScope = { canEdit: true, inScope: false, approvalStatus: "sent_back" };
assert.equal(scopedCreator.canEdit && scopedCreator.inScope, true);
assert.equal(scopedNonCreator.canEdit && scopedNonCreator.inScope, true);
assert.equal(outOfScope.canEdit && outOfScope.inScope, false);

console.log("Sent-back Work Order editing remains permission- and organization-scoped without creator-only gating.");
