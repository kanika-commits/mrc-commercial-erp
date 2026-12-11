import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = new URL("../../", import.meta.url).pathname;
const clientRoots = ["app", "src", "components"];
const sourceFiles = [];

function collect(directory) {
  for (const entry of fs.readdirSync(path.join(root, directory), { withFileTypes: true })) {
    const relative = path.join(directory, entry.name);
    if (entry.name === "api" || entry.name === "node_modules" || entry.name === ".next") continue;
    if (entry.isDirectory()) collect(relative);
    else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) sourceFiles.push(relative);
  }
}

for (const directory of clientRoots) collect(directory);

test("client application data remains server-mediated", () => {
  const violations = [];
  for (const relative of sourceFiles) {
    const source = fs.readFileSync(path.join(root, relative), "utf8");
    if (/supabase\.(from|rpc)\s*\(/.test(source)) violations.push(`${relative}: direct table/RPC client`);
    if (/supabase\.storage\.(from|upload|download|remove)\s*\(/.test(source) && relative !== "app/settings/purchase-order-masters/po-templates/page.tsx") violations.push(`${relative}: direct Storage client`);
  }
  assert.deepEqual(violations, []);
});

test("client Auth usage is limited to the browser Auth client", () => {
  for (const relative of sourceFiles) {
    const source = fs.readFileSync(path.join(root, relative), "utf8");
    if (!source.includes("@/lib/supabase")) continue;
    assert.doesNotMatch(source, /supabase\.(from|rpc)\s*\(/, relative);
    if (relative !== "app/settings/purchase-order-masters/po-templates/page.tsx") assert.doesNotMatch(source, /supabase\.storage\.(from|upload|download|remove)\s*\(/, relative);
  }
});

test("the sole browser Storage upload uses an API-issued signed upload", () => {
  const source = fs.readFileSync(path.join(root, "app/settings/purchase-order-masters/po-templates/page.tsx"), "utf8");
  assert.match(source, /\/api\/procurement\/purchase-orders\/template-source/);
  assert.match(source, /uploadToSignedUrl\(prepared\.path, prepared\.token, selected\)/);
  assert.doesNotMatch(source, /\.upload\s*\(|\.remove\s*\(|\.download\s*\(/);
});
