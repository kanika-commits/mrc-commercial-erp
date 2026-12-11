import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import test from "node:test";

const root = new URL("../../", import.meta.url).pathname;
const read = (relative) => fs.readFileSync(`${root}${relative}`, "utf8");

test("server permission authentication separates anon Auth from service-role data access", () => {
  const source = read("lib/serverPermissions.ts");
  assert.match(source, /createClient\(supabaseUrl, anonKey\)/);
  assert.match(source, /authClient\.auth\.getUser\(token\)/);
  assert.match(source, /createClient\(supabaseUrl, serviceRoleKey\)/);
  assert.match(source, /loadActiveAccountContext\(admin, user\)/);
  assert.doesNotMatch(source, /authClient\.from\(|authClient\.rpc\(/);
});

test("signed PO template upload is server-issued and organization-prefixed", () => {
  const source = read("app/api/procurement/purchase-orders/template-source/route.ts");
  assert.match(source, /requirePurchaseOrderAny/);
  assert.match(source, /organizationId = access\.tenantContext\?\.organizationId/);
  assert.match(source, /company\.data\.organization_id !== organizationId/);
  assert.match(source, /safeObjectKey\(\[organizationId, "pending"/);
  assert.match(source, /createSignedUploadUrl\(path\)/);
  assert.match(source, /procurement-po-template-documents/);
});

test("known permission-only routes remain an explicit module-entitlement review set", () => {
  const candidates = [
    "app/api/admin/users/route.ts",
    "app/api/admin/users/[id]/route.ts",
    "app/api/audit/route.ts",
    "app/api/companies/route.ts",
    "app/api/credit-notes/documents/route.ts",
    "app/api/invoices/register/route.ts",
    "app/api/ra-bills/register/route.ts",
    "app/api/sites/route.ts",
    "app/api/work-orders/[id]/revisions/route.ts",
    "app/api/work-orders/[id]/revisions/[revisionId]/route.ts",
    "app/api/work-orders/[id]/revisions/[revisionId]/preview/route.ts",
  ];
  for (const relative of candidates) {
    const source = read(relative);
    assert.match(source, /requirePermission\(/, relative);
    assert.doesNotMatch(source, /organization_modules|resolveTenantContext|tenantContext/, relative);
  }
});

test("module entitlement is enforced before non-owner permission access", () => {
  const source = read("lib/serverPermissions.ts");
  assert.match(source, /enforceOrganizationModule/);
  assert.match(source, /resolveTenantContextForRequest/);
  assert.match(source, /enabledModules\.includes\(moduleCode\)/);
  assert.match(source, /roleCodes\.includes\("platform_owner"\)/);
});

test("organization-bound employee and revision RPC contracts are source-enforced", () => {
  const employeeMigration = read("supabase/migrations/202611260004_employee_code_organization_scope.sql");
  assert.match(employeeMigration, /next_employee_code_for_organization\(p_organization_id uuid\)/);
  assert.match(employeeMigration, /organization_id = p_organization_id/);
  assert.match(employeeMigration, /revoke all on function public\.next_employee_code_for_organization/);

  const revisionMigration = read("supabase/migrations/202611260005_harden_pilot_revision_approval_scope.sql");
  assert.match(revisionMigration, /approve_work_order_pilot_revision\(\s*p_revision_id uuid,\s*p_organization_id uuid/);
  assert.match(revisionMigration, /r\.organization_id = p_organization_id/);
  assert.match(revisionMigration, /w\.organization_id = p_organization_id/);
  assert.match(revisionMigration, /drop function if exists public\.approve_work_order_pilot_revision\(uuid\)/);
  assert.match(read("app/api/work-orders/[id]/revisions/[revisionId]/route.ts"), /p_organization_id: found\.tenant\.organizationId/);
});

test("unresolved tenant RPC paths fail closed before their callers can reach a mutation", () => {
  const permissions = read("lib/serverPermissions.ts");
  assert.match(permissions, /temporarilyDisabledRpcOperation/);
  assert.match(permissions, /Pilot RA Bill hard-delete is temporarily unavailable/);
  assert.match(permissions, /Pilot RA Bill approval and send-back are temporarily unavailable/);
  const procurement = read("lib/serverPurchaseOrderAccess.ts");
  assert.match(procurement, /Purchase requisition creation is temporarily unavailable/);
  assert.match(procurement, /Purchase requisition approval is temporarily unavailable/);
  assert.match(procurement, /status: 503/);
});

test("tenant-facing application code does not call the legacy zero-argument employee-code RPC", () => {
  for (const relative of ["app", "lib"]) {
    const result = spawnSync("rg", ["-n", "next_employee_code\\(\\)", relative], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 1, `legacy employee-code call found in ${relative}: ${result.stdout || result.stderr}`);
    const output = result.stdout || "";
    assert.equal(output.trim(), "", `legacy employee-code call found in ${relative}`);
  }
  assert.match(read("supabase/migrations/202607310004_system_generated_employee_codes.sql"), /next_employee_code\(\)/);
});
