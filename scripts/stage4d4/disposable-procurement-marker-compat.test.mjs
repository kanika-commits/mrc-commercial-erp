import assert from "node:assert/strict";
import fs from "node:fs";

const source = fs.readFileSync("lib/disposableProcurementCleanup.server.ts", "utf8");
assert.match(source, /function isUnavailableMarkerSchemaError/);
assert.match(source, /marker\.error && isUnavailableMarkerSchemaError\(marker\.error\)/g);
assert.match(source, /Legacy Production schemas may not have optional disposable-run marker/);
assert.match(source, /ordinary writes must\n  \/\/ remain usable against an older organization schema/);
console.log("Disposable Procurement marker compatibility contract: PASS");
