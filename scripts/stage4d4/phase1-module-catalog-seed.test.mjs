import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
const migration = fs.readFileSync(
  path.join(root, "supabase/migrations/202611270004_seed_phase1_control_plane_modules.sql"),
  "utf8",
);
const bootstrap = fs.readFileSync(
  path.join(root, "supabase/test-bootstrap/phase1-control-plane-bootstrap.sql"),
  "utf8",
);
const provisioning = fs.readFileSync(
  path.join(root, "supabase/migrations/202611270003_provision_organization_super_admin_access.sql"),
  "utf8",
);
const bootstrapGuard = bootstrap.slice(bootstrap.indexOf("create or replace function public.provision_organization_control_plane"));
const assignmentRoute = fs.readFileSync(
  path.join(root, "app/api/admin/organizations/[id]/modules/route.ts"),
  "utf8",
);

const rows = [
  ["settings", "companies", "Companies", "/companies", "1"],
  ["settings", "sites", "Sites", "/sites", "2"],
  ["administration", "users", "Users", "/admin/users", "3"],
];

function assertSeed(text, label) {
  assert.match(text, /module_group\s*,\s*module_code\s*,\s*module_name\s*,\s*route\s*,\s*sort_order\s*,\s*status/);
  for (const [group, code, name, route, order] of rows) {
    assert.ok(text.includes(`('${group}', '${code}', '${name}', '${route}', ${order}, 'active')`), `${label} must seed ${code} with source-backed metadata`);
  }
}

test("Phase 1 catalog seed contains only the three source-backed control-plane rows", () => {
  assertSeed(migration, "forward migration");
  assertSeed(bootstrap, "fresh bootstrap");
  assert.match(migration, /on\s+conflict\s*\(module_code\)\s+do\s+update/i);
  assert.match(migration, /status\s*=\s*'active'/i);
  assert.doesNotMatch(
    migration,
    /work_orders|vendors|labour|hr_|procurement|purchase|invoice|payment|ra_bills|requisition/i,
    "the Phase 1 seed must not make blocked ERP modules assignable",
  );
});

test("provisioning and assignment remain fail-closed on missing or inactive catalog rows", () => {
  assert.match(bootstrapGuard, /m\.status\s*=\s*'active'/i);
  assert.match(bootstrapGuard, /m\.module_code\s+is\s+null/i);
  assert.match(bootstrapGuard, /One or more requested modules are not active catalog modules/i);
  assert.match(provisioning, /Only source-verified ready modules may be enabled/i);
  assert.match(assignmentRoute, /eq\("status",\s*"active"\)/);
  assert.match(assignmentRoute, /Module is not an active catalog module/i);
  assert.match(assignmentRoute, /if \(enabled && !readiness\.ready\)/);
});

test("catalog seed is organization-neutral and does not write entitlements or permissions", () => {
  assert.doesNotMatch(migration, /organization_modules|role_permissions|user_roles|organizations/i);
  assert.doesNotMatch(bootstrap.match(/insert into public\.erp_modules[\s\S]*?create table public\.hr_departments/i)?.[0] || "", /organization_modules|role_permissions/);
});
