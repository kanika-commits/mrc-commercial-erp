import fs from "node:fs";
import assert from "node:assert/strict";

const source = fs.readFileSync("lib/disposableCombinedCleanup.server.ts", "utf8");

for (const marker of [
  "PROCUREMENT_ENTITLEMENT_CODES",
  "organization_modules",
  "procurement entitlements lack exact-run provenance",
  "loadDisposableProcurementCleanupSnapshot",
  "loadHrLabourCleanupSnapshot",
  "executeDisposableProcurementCleanup",
  "executeHrLabourCleanup",
  "dryRun",
  "work_order_item_masters",
]) assert.ok(source.includes(marker), `missing combined-cleanup marker: ${marker}`);

assert.ok(
  source.indexOf("executeDisposableProcurementCleanup") < source.indexOf("executeHrLabourCleanup"),
  "procurement cleanup must run before HR/vendor cleanup",
);

console.log("Combined disposable cleanup fail-closed contract passed.");
