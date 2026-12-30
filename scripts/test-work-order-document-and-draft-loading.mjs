import assert from "node:assert/strict";
import fs from "node:fs";

const documents = fs.readFileSync("app/api/work-orders/documents/route.ts", "utf8");
const draft = fs.readFileSync("app/work-orders/new/structured/page.tsx", "utf8");

assert.match(documents, /await verifyWorkOrderDriveDocument\(/);
assert.doesNotMatch(documents, /Configured Supabase Storage Work Orders cannot use a Drive document/);
assert.match(draft, /setLookupLoading\(true\);/);
assert.match(draft, /const loadingAuthorizedData = draftLoading \|\| lookupLoading/);
assert.match(draft, /const blockingError = loadingAuthorizedData \? ""/);
assert.match(draft, /setDraftError\(e\?\.message \|\| "The saved Work Order draft could not be loaded\."\)/);

console.log("Work Order Drive compatibility and draft loading-state contract: PASS");
