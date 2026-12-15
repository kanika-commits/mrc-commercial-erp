import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const previewApi = read("app/api/work-orders/preview/route.ts");
const draftApi = read("app/api/work-orders/drafts/[id]/preview/route.ts");
const previewPage = read("app/work-orders/new/structured/preview/page.tsx");
const packageServer = read("lib/workOrderPdfPackage.server.ts");

assert.match(previewApi, /assertRenderedWorkOrderPdf/);
assert.match(draftApi, /assertRenderedWorkOrderPdf/);
assert.match(packageServer, /getPageCount\(\) < 1/);
assert.match(packageServer, /normalizedEntries\(\)\.Contents/);
assert.match(packageServer, /contents\.size\(\) > 0/);
assert.match(previewPage, /URL\.createObjectURL\(new Blob/);
assert.match(previewPage, /The Work Order PDF preview is invalid or empty/);
assert.match(previewPage, /URL\.revokeObjectURL/);

console.log("Work Order PDF preview contract: PASS");
