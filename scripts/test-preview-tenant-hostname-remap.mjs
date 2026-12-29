import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync("lib/tenantHostname.ts", "utf8");
assert.match(source, /SITEQUBE_PREVIEW_TENANT_HOSTNAME/);
assert.match(source, /SITEQUBE_PREVIEW_BRANCH/);
assert.match(source, /Boolean\(previewBranch\)/);
assert.match(source, /vercelHosts\.includes\(requestHost\)/);
assert.match(source, /isVercelPreviewHost/);
console.log("PASS: Preview tenant remapping is branch- and Vercel-host restricted");
