import fs from "node:fs";

const route = fs.readFileSync("app/api/admin/disposable-g-run-resume/route.ts", "utf8");
const client = fs.readFileSync("app/organizations/[id]/OrganizationDetailClient.tsx", "utf8");

for (const value of [
  "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  "run_RUNTIME_E2E_G_20261204_1045",
  'disposable_test_status !== "cleaning"',
  "loadDisposableProcurementCleanupSnapshot",
  "buildDisposableProcurementCleanupPlan",
  "disposable_test_status: \"active\"",
]) if (!route.includes(value)) throw new Error(`missing resume guard: ${value}`);

if (!route.includes("disposable_test_auth_user_id") || !route.includes("untrackedDependents") || !route.includes("unsafeOperations")) throw new Error("resume ownership/safety proof missing");
if (!route.includes('writes: ["organizations.disposable_test_status only"]')) throw new Error("resume write scope is not narrow");
if (route.includes("storage.remove") || route.includes(".delete(")) throw new Error("resume route must not delete data");
if (!client.includes("/api/admin/disposable-g-run-resume")) throw new Error("resume control is not wired through the app");

console.log("Disposable G run resume contract: PASS");
