import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cleanup = readFileSync("lib/disposableProcurementCleanup.server.ts", "utf8");
const page = readFileSync("app/purchase/purchase-orders/new/page.tsx", "utf8");
const list = readFileSync("app/api/procurement/purchase-orders/route.ts", "utf8");
const detail = readFileSync("app/purchase/purchase-orders/[id]/page.tsx", "utf8");
const revisionStatus = readFileSync("lib/procurement/purchaseOrderRevisionStatus.ts", "utf8");

assert.match(cleanup, /export async function trackDisposableProcurementRecord[\s\S]*?if \(!featureEnabled\(\)\) return;[\s\S]*?select\("is_disposable_test,disposable_test_run_id,disposable_test_status"\)/);
assert.match(page, /termsTemplateForSave = savedTemplate \|\| selectedTerms \|\| companyTerms\.find/);
assert.match(page, /standard_terms_template_id: savedTermsSnapshot\?\.template_id \|\| termsTemplateForSave\.id/);
assert.match(list, /isPurchaseOrderRevision\(row\).*\["draft", "pending_approval", "sent_back"\]/s);
assert.match(detail, /revisionHistoryLabel/);
assert.match(detail, /isPurchaseOrderRevision\(row\)/);
assert.match(list, /revision_indicator: purchaseOrderRevisionIndicator\(selected, Boolean\(open\)\)/);
assert.doesNotMatch(list, /revision_indicator: purchaseOrderRevisionIndicator\(selected, Boolean\(open\)\) \|\|/);
assert.match(revisionStatus, /if \(row\?\.superseded_by_revision_id\) return "Superseded"/);
assert.match(revisionStatus, /if \(hasOpenRevision && isPurchaseOrderRevision\(row\)\) return "Revision in Progress"/);
assert.match(revisionStatus, /\["approved", "issued"\].includes/);

console.log("Purchase Order Production compatibility contract passed.");
