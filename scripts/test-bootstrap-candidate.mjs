import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = new URL("../", import.meta.url).pathname;
const bootstrap = path.join(root, "supabase/test-bootstrap");
const review = fs.readFileSync(path.join(bootstrap, "clone-test-bootstrap-review.md"), "utf8");
const manifest = fs.readFileSync(path.join(bootstrap, "clone-test-bootstrap-object-manifest.md"), "utf8");
const phase1Candidate = fs.readFileSync(path.join(bootstrap, "phase1-control-plane-bootstrap.sql"), "utf8");

assert.match(review, /Status: \*\*review-only; do not apply\*\*/);
assert.match(review, /No executable `bootstrap\.sql` is emitted/);
assert.match(phase1Candidate, /REVIEW-ONLY CANDIDATE/);
assert.match(phase1Candidate, /separate ERP Clone Local TEST project only/);
assert.match(review, /MRC ACLs cannot be reused/);
assert.match(manifest, /storage\.objects/);
assert.match(manifest, /\| disabled \|/);
assert.match(manifest, /next_employee_code_for_organization/);
assert.doesNotMatch(review, /password\s*[:=]\s*[^\s`]+/i);
assert.doesNotMatch(manifest, /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/);

const executableCandidates = fs.readdirSync(bootstrap).filter((name) => /^bootstrap\.sql$/i.test(name));
assert.deepEqual(executableCandidates, [], "an executable bootstrap must not exist while blockers remain");

for (const relative of [
  "app/api/work-orders/pilot-ra-bills/approvals/[id]/route.ts",
  "app/api/work-orders/pilot-ra-bills/[id]/route.ts",
  "app/api/procurement/requisitions/route.ts",
  "app/api/procurement/requisitions/[id]/approve/route.ts",
]) {
  const source = fs.readFileSync(path.join(root, relative), "utf8");
  assert.ok(source.includes("requirePermission") || source.includes("requirePurchaseOrderPermission"), relative);
}

console.log("clone TEST bootstrap candidate static checks passed; package remains NOT READY");
