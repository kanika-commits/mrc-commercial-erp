import assert from "node:assert/strict";
import fs from "node:fs";

const matrix = fs.readFileSync("lib/permissionMatrix.ts", "utf8");
const server = fs.readFileSync("lib/serverPermissions.ts", "utf8");
const visibility = fs.readFileSync("lib/permissionVisibility.ts", "utf8");
const shell = fs.readFileSync("components/AppShell.tsx", "utf8");
const guard = fs.readFileSync("components/AuthGuard.tsx", "utf8");
const register = fs.readFileSync("app/api/work-orders/register/route.ts", "utf8");
const migration = fs.readFileSync("supabase/migrations/202612140001_independent_form_permission_catalog.sql", "utf8");
const draftHelper = fs.readFileSync("lib/serverWorkOrderDraft.ts", "utf8");
const workOrderFormRoutes = [
  "app/api/work-orders/create/route.ts",
  "app/api/work-orders/create-lookups/route.ts",
  "app/api/work-orders/preview/route.ts",
  "app/api/work-orders/suggest-number/route.ts",
].map((file) => fs.readFileSync(file, "utf8"));
const raFormRoutes = [
  "app/api/work-orders/pilot-ra-bills/route.ts",
  "app/api/work-orders/pilot-ra-bills/[id]/route.ts",
  "app/api/work-orders/pilot-ra-bills/[id]/detail/route.ts",
  "app/api/work-orders/pilot-ra-bills/[id]/preview/route.ts",
  "app/api/work-orders/pilot-ra-bills/[id]/attachments/route.ts",
].map((file) => fs.readFileSync(file, "utf8"));

assert.match(matrix, /work_order_forms: \["view", "add", "edit"\]/);
assert.match(matrix, /ra_bill_forms: \["view", "add", "edit"\]/);
assert.match(server, /export async function requireExactPermission/);
assert.match(server, /permission\.module_code === moduleCode/);
assert.match(visibility, /work_order_forms: \{ visible_group: "Purchase"/);
assert.match(visibility, /ra_bill_forms: \{ visible_group: "Project Management"/);
assert.match(shell, /navActionLeaf\("Work Order Forms", "work_order_forms", "add"/);
assert.match(shell, /navActionLeaf\("RA Bills Form", "ra_bill_forms", "add"/);
assert.match(guard, /pathname === "\/forms\/work-orders".*work_order_forms/);
assert.match(guard, /pathname === "\/forms\/pilot\/ra-bills".*ra_bill_forms/);
assert.match(register, /pilot_only.*requireExactPermission\(request, "work_order_forms", "view"\)/s);
assert.match(draftHelper, /requireExactPermission\(request, "work_order_forms", "edit"\)/);
assert.match(migration, /work_order_forms.*Work Order Forms/s);
assert.match(migration, /ra_bill_forms.*RA Bill Form/s);
for (const source of workOrderFormRoutes) assert.match(source, /requireExactPermission\(request, "work_order_forms"/);
for (const source of raFormRoutes) assert.match(source, /requireExactPermission\(request, "ra_bill_forms"/);
console.log("Independent Work Order Forms and RA Bill Form permission checks passed.");
