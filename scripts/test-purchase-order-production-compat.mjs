import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cleanup = readFileSync("lib/disposableProcurementCleanup.server.ts", "utf8");
const page = readFileSync("app/purchase/purchase-orders/new/page.tsx", "utf8");

assert.match(cleanup, /export async function trackDisposableProcurementRecord[\s\S]*?if \(!featureEnabled\(\)\) return;[\s\S]*?select\("is_disposable_test,disposable_test_run_id,disposable_test_status"\)/);
assert.match(page, /termsTemplateForSave = savedTemplate \|\| selectedTerms \|\| companyTerms\.find/);
assert.match(page, /standard_terms_template_id: savedTermsSnapshot\?\.template_id \|\| termsTemplateForSave\.id/);

console.log("Purchase Order Production compatibility contract passed.");
