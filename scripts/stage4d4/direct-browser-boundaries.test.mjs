import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const root = new URL("../../", import.meta.url).pathname;
const read = (relative) => fs.readFileSync(`${root}${relative}`, "utf8");

test("high-risk browser writes use tenant-aware server routes", () => {
  const adminUserPage = read("src/app/admin/users/[id]/page.tsx");
  const permissionsPage = read("app/admin/permissions/page.tsx");
  const deleteButton = read("components/DeleteWorkOrderButton.tsx");

  for (const source of [adminUserPage, permissionsPage, deleteButton]) {
    assert.doesNotMatch(source, /from\(["'](?:profiles|roles|role_permissions|user_roles|user_access_assignments|user_permission_overrides|work_orders)["']\)/);
    assert.doesNotMatch(source, /from\s+["']@\/lib\/supabase["']/);
  }

  assert.match(adminUserPage, /\/api\/admin\/users\//);
  assert.match(permissionsPage, /\/api\/admin\/permissions/);
  assert.match(deleteButton, /\/api\/work-orders\//);
});

test("server mutation paths enforce authorization and organization predicates", () => {
  const userRoute = read("app/api/admin/users/[id]/route.ts");
  const permissionsRoute = read("app/api/admin/permissions/route.ts");
  const workOrderRoute = read("app/api/work-orders/[id]/route.ts");

  assert.match(userRoute, /requirePermission\(request, "users", "edit"\)/);
  assert.match(userRoute, /loadActorOrganizationScope/);
  assert.match(userRoute, /canAccessTargetUser/);
  assert.match(permissionsRoute, /requirePlatformOwner/);
  assert.match(workOrderRoute, /requirePermission\(request, "work_orders", "delete"\)/);
  assert.match(workOrderRoute, /\.eq\("organization_id", scopedWorkOrder\.workOrder\.organization_id\)/);
});

test("remaining tenant pages do not use the anon table client", () => {
  const pages = [
    "app/companies/[id]/page.tsx",
    "app/companies/[id]/edit/page.tsx",
    "app/company-bank-accounts/page.tsx",
    "app/company-bank-accounts/[id]/page.tsx",
    "app/company-bank-accounts/[id]/edit/page.tsx",
    "app/company-bank-accounts/new/page.tsx",
    "app/invoices/[id]/page.tsx",
    "app/organizations/page.tsx",
    "app/organizations/[id]/edit/page.tsx",
    "app/payments/[id]/page.tsx",
    "app/sites/[id]/page.tsx",
    "app/sites/[id]/edit/page.tsx",
    "app/vendors/[id]/page.tsx",
    "app/work-orders/new/page.tsx",
    "components/hr/useHrLookups.ts",
  ];
  const tenantTables = /from\(["'](?:companies|company_bank_accounts|erp_modules|invoices|organizations|payments|profiles|role_permissions|roles|sites|user_access_assignments|user_permission_overrides|user_roles|vendors|work_orders)["']\)/;
  for (const page of pages) {
    const source = read(page);
    assert.doesNotMatch(source, tenantTables, page);
  }
});

test("migrated tenant APIs resolve and constrain organization scope", () => {
  const routes = [
    ["app/api/companies/[id]/route.ts", /resolveTenantContextForRequest|loadOrganizationScopeForUser/, /organization_id/],
    ["app/api/sites/[id]/route.ts", /resolveTenantContextForRequest|loadOrganizationScopeForUser/, /organization_id/],
    ["app/api/organizations/route.ts", /requirePlatformOwner/, /organization_id/],
    ["app/api/company-bank-accounts/route.ts", /assertCompanyBankAccountPermission|loadOrganizationScopeForUser/, /organization_id/],
    ["app/api/company-bank-accounts/[id]/route.ts", /assertCompanyBankAccountPermission|loadOrganizationScopeForUser/, /organization_id/],
    ["app/api/invoices/[id]/route.ts", /requirePermission/, /resolveTenantContextForRequest|organization_id/],
    ["app/api/payments/[id]/route.ts", /requirePermission/, /resolveTenantContextForRequest|organization_id/],
    ["app/api/vendors/[id]/route.ts", /requirePermission|resolveTenantContextForRequest/, /organization_id/],
    ["app/api/work-orders/create-lookups/route.ts", /requirePermission/, /resolveTenantContextForRequest|organization_id/],
    ["app/api/work-orders/suggest-number/route.ts", /requirePermission/, /resolveTenantContextForRequest|organization_id/],
  ];
  for (const [path, authorization, scope] of routes) {
    const source = read(path);
    assert.match(source, authorization, path);
    assert.match(source, scope, path);
  }
});

test("organization administration keeps global selection and tenant detail boundaries", () => {
  assert.match(read("app/api/organizations/route.ts"), /requirePlatformOwner/);
  assert.match(read("app/api/admin/organizations/[id]/route.ts"), /requirePlatformOwner/);
  const detail = read("app/api/organizations/[id]/detail/route.ts");
  assert.match(detail, /loadPermissionContext/);
  assert.match(detail, /resolveTenantContextForRequest/);
  assert.match(detail, /Organization was not found/);
});
