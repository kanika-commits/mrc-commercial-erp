import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ts from "typescript";

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "siteqube-terms-"));
const source = fs.readFileSync("lib/procurement/standardTerms.ts", "utf8");
const output = path.join(temp, "standardTerms.mjs");
fs.writeFileSync(output, ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
const { parsePurchaseOrderStandardTerms } = await import(output);

const structured = parsePurchaseOrderStandardTerms(JSON.stringify({ sections: [
  { position: 2, title: "Payment", body_text: "Full payment clause body." },
  { position: 1, heading: "Scope", clause_body: "Complete scope body." },
] }));
assert.deepEqual(structured, { kind: "structured", clauses: [
  { heading: "Scope", clause_body: "Complete scope body.", sort_order: 1 },
  { heading: "Payment", clause_body: "Full payment clause body.", sort_order: 2 },
] });

const legacy = parsePurchaseOrderStandardTerms("1. Scope\nThe complete scope body.\n\n2. Payment\nThe complete payment body.");
assert.equal(legacy?.kind, "text");
assert.match(legacy?.text || "", /complete scope body/);
assert.match(legacy?.text || "", /complete payment body/);

console.log("Terms formatting compatibility: PASS");
