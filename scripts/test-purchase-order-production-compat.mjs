import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cleanup = readFileSync("lib/disposableProcurementCleanup.server.ts", "utf8");
const page = readFileSync("app/purchase/purchase-orders/new/page.tsx", "utf8");
const list = readFileSync("app/api/procurement/purchase-orders/route.ts", "utf8");
const detail = readFileSync("app/purchase/purchase-orders/[id]/page.tsx", "utf8");

assert.match(cleanup, /export async function trackDisposableProcurementRecord[\s\S]*?if \(!featureEnabled\(\)\) return;[\s\S]*?select\("is_disposable_test,disposable_test_run_id,disposable_test_status"\)/);
assert.match(page, /termsTemplateForSave = savedTemplate \|\| selectedTerms \|\| companyTerms\.find/);
assert.match(page, /standard_terms_template_id: savedTermsSnapshot\?\.template_id \|\| termsTemplateForSave\.id/);
assert.match(list, /isPurchaseOrderRevision\(row\).*\["draft", "pending_approval", "sent_back"\]/s);
assert.match(detail, /revisionHistoryLabel/);
assert.match(detail, /isPurchaseOrderRevision\(row\)/);

console.log("Purchase Order Production compatibility contract passed.");
