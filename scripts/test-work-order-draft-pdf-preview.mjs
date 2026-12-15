import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const page = read("app/work-orders/drafts/[id]/page.tsx");
const structuredPage = read("app/work-orders/new/structured/page.tsx");
const structuredPreviewPage = read("app/work-orders/new/structured/preview/page.tsx");
const route = read("app/api/work-orders/drafts/[id]/preview/route.ts");

assert.match(page, /const REQUEST_TIMEOUT_MS = 30000/);
assert.match(page, /content-type/);
assert.match(page, /payload\.error/);
assert.match(page, /data-testid="work-order-draft-pdf"/);
assert.match(page, /pdfRequestRef/);
assert.match(page, /if \(pdfRequestRef\.current\) return/);
assert.match(page, /pdfRequestRef\.current = null;/);
assert.match(page, /activeRequest\?\.abort\(\)/);
assert.match(structuredPage, /if \(revisionId \|\| draftId\) \{/);
assert.match(structuredPreviewPage, /if \(revisionId \|\| draftId\) \{/);
assert.match(route, /assertRenderedWorkOrderPdf/);
assert.match(route, /result\.admin\.from\("companies"\)[\s\S]*organization_id/);
assert.match(route, /result\.admin\.from\("sites"\)[\s\S]*organization_id/);
assert.match(route, /result\.admin\.from\("work_order_vendors"\)[\s\S]*organization_id/);
assert.match(route, /result\.admin\.from\("work_order_items"\)[\s\S]*organization_id/);
assert.doesNotMatch(route, /work_order_vendors"\)\.select\("vendor_id,vendor_role,vendors\(\*\)/);
assert.doesNotMatch(route, /work_order_items"\)\.select\("\*"\)/);
assert.match(route, /The Work Order draft preview could not be generated: \$\{message\}/);

console.log("Work Order draft PDF preview contract: PASS");
