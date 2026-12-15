import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(p, "utf8");
const matrix = read("lib/permissionMatrix.ts");
const visibility = read("lib/permissionVisibility.ts");
const shell = read("components/AppShell.tsx");
const guard = read("components/AuthGuard.tsx");
const modulePage = read("components/ModulePage.tsx");
const migration = read("supabase/migrations/202612120002_separate_work_order_and_ra_bill_forms_permissions.sql");
const supporting = [
  "app/api/work-orders/[id]/items/route.ts",
  "app/api/work-orders/suggest-number/route.ts",
  "app/api/work-orders/vendors/route.ts",
  "app/api/work-orders/pilot/availability/route.ts",
  "app/api/work-orders/pilot-ra-bills/[id]/attachments/route.ts",
  "app/api/work-orders/pilot-ra-bills/route.ts",
  "app/api/work-orders/pilot-ra-bills/[id]/preview/route.ts",
].map(read);

for (const resource of ["work_order_forms", "ra_bill_forms"]) {
  assert.match(matrix, new RegExp(`${resource}:`));
  assert.match(visibility, new RegExp(`${resource}:`));
}
assert.match(shell, /Work Order Forms", "work_order_forms"/);
assert.match(shell, /RA Bills Form", "ra_bill_forms"/);
assert.match(guard, /work_order_forms/);
assert.match(guard, /ra_bill_forms/);
assert.match(modulePage, /work_order_forms.*view/);
assert.match(modulePage, /ra_bill_forms.*view/);
assert.match(migration, /source\.module_code = 'work_orders'/);
assert.doesNotMatch(migration, /office@mrcgroup\.in/i);
assert.ok(supporting.some((source) => source.includes('"work_order_forms"')));
assert.ok(supporting.some((source) => source.includes('"ra_bill_forms"')));
assert.match(read("app/work-orders/new/structured/page.tsx"), /x-form-surface.*work_order_forms/);
assert.match(read("app/work-orders/page.tsx"), /accessLoading/);
assert.match(read("app/work-orders/page.tsx"), /canAddForm/);
assert.match(read("app/work-orders/new/structured/page.tsx"), /Checking access/);
assert.match(read("app/work-orders/new/structured/page.tsx"), /!draftId && !revisionId && !canAddForm/);
assert.match(read("app/work-orders/new/structured/page.tsx"), /accessLoading \|\| !access/);
assert.match(read("app/forms/pilot/ra-bills/new/page.tsx"), /x-form-surface.*ra_bill_forms/);

console.log("Form permission resources and scoped migration wiring are present.");
