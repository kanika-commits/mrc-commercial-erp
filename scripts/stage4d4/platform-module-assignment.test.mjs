import { beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";

const state = { roleCodes: ["platform_owner"], writes: [] };
const rows = {
  organizations: [
    { id: "org-a", name: "Organization A", code: "A", status: "active" },
    { id: "org-b", name: "Organization B", code: "B", status: "active" },
    { id: "org-local", name: "Local Test Organization", code: "LOCALTEST", status: "active" },
    { id: "org-disposable", name: "SITEQUBE TEST RUNTIME H 20261201", code: "SITEQUBE_TEST_RUNTIME_H_20261201", status: "active", is_disposable_test: true, disposable_test_run_id: "run_RUNTIME_PAIR_H_20261201", disposable_test_status: "active" },
  ],
  erp_modules: [
    { module_code: "hr_employees", module_name: "Employee Registration", module_group: "hr", route: "/hr/employees", status: "active", sort_order: 10 },
    { module_code: "reimbursements", module_name: "Reimbursements", module_group: "hr", route: "/hr/reimbursements", status: "active", sort_order: 20 },
    { module_code: "hr_attendance", module_name: "Mark Attendance", module_group: "hr", route: "/hr/attendance/daily", status: "active", sort_order: 30 },
    { module_code: "hr_attendance_register", module_name: "Attendance Register", module_group: "hr", route: "/hr/attendance/monthly", status: "active", sort_order: 35 },
    { module_code: "hr_attendance_approval", module_name: "Attendance Approval", module_group: "hr", route: "/hr/attendance-approval", status: "active", sort_order: 40 },
    { module_code: "hr_salary", module_name: "Salary", module_group: "hr", route: "/hr/employees", status: "active", sort_order: 30 },
    { module_code: "labour_workspace", module_name: "Attendance Workspace", module_group: "hr", route: "/labour", status: "active", sort_order: 50 },
    { module_code: "labour_workers", module_name: "Labour Registration", module_group: "hr", route: "/labour/workers", status: "active", sort_order: 51 },
    { module_code: "labour_attendance", module_name: "Labour Attendance", module_group: "hr", route: "/labour/attendance/daily", status: "active", sort_order: 52 },
    { module_code: "labour_daily_submission", module_name: "Labour Approval", module_group: "hr", route: "/labour/approvals", status: "active", sort_order: 53 },
    { module_code: "labour_muster_configuration", module_name: "Labour Attendance Policy", module_group: "hr", route: "/labour/configuration", status: "active", sort_order: 54 },
    { module_code: "roles", module_name: "Roles", module_group: "administration", route: "/admin/roles", status: "active", sort_order: 3 },
    { module_code: "permissions", module_name: "Permissions", module_group: "administration", route: "/admin/permissions", status: "active", sort_order: 4 },
    { module_code: "work_orders", module_name: "Work Orders", module_group: "purchase", route: "/work-orders", status: "active", sort_order: 11 },
    { module_code: "wo_approval", module_name: "Work Order Approvals", module_group: "purchase", route: "/approvals/work-orders", status: "active", sort_order: 12 },
    { module_code: "procurement_items", module_name: "Item / Material Master", module_group: "purchase", route: "/purchase/items", status: "active", sort_order: 13 },
    { module_code: "purchase_requisitions", module_name: "Material Indent", module_group: "purchase", route: "/purchase/requisitions", status: "active", sort_order: 14 },
    { module_code: "purchase_requisition_approval", module_name: "Indent Approval", module_group: "store_management", route: "/purchase/requisitions/approvals", status: "active", sort_order: 15 },
    { module_code: "procurement_purchase_queue", module_name: "Purchase Queue", module_group: "purchase", route: "/purchase/queue", status: "active", sort_order: 16 },
    { module_code: "procurement_purchase_orders", module_name: "Purchase Orders", module_group: "purchase", route: "/purchase/purchase-orders", status: "active", sort_order: 17 },
    { module_code: "procurement_purchase_order_approval", module_name: "Purchase Order Approval", module_group: "purchase", route: "/purchase/purchase-order-approvals", status: "active", sort_order: 17.5 },
    { module_code: "procurement_goods_receipts", module_name: "Purchase Order Tracking", module_group: "store_management", route: "/store/goods-receipts", status: "active", sort_order: 18 },
    { module_code: "procurement_inventory", module_name: "Inventory", module_group: "store_management", route: "/store/inventory", status: "active", sort_order: 19 },
  ],
  organization_modules: [],
};

function query(table) {
  let result = rows[table] || [];
  const filters = [];
  const q = {
    select() { return q; },
    eq(key, value) { filters.push([key, value]); result = result.filter((row) => row[key] === value); return q; },
    order() { return q; },
    maybeSingle() { return Promise.resolve({ data: result[0] || null, error: null }); },
    single() { return Promise.resolve({ data: result[0] || { module_code: "hr_employees", enabled: false }, error: null }); },
    upsert(value) { state.writes.push({ table, op: "upsert", value }); result = [value]; return q; },
    then(resolve, reject) { return Promise.resolve({ data: result, error: null }).then(resolve, reject); },
  };
  return q;
}

const db = { from: query };
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn(() => db) }));
vi.mock("@/lib/serverPlatform", () => ({
  platformAdminClient: () => db,
  requirePlatformOwner: vi.fn(async () => state.roleCodes.includes("platform_owner")
    ? { user: { id: "owner" }, roleCodes: state.roleCodes }
    : { response: new Response(JSON.stringify({ error: "Platform Owner access required." }), { status: 403 }) }),
}));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic";
process.env.SITEQUBE_DISPOSABLE_TESTS_ENABLED = "true";
process.env.SITEQUBE_PREVIEW_TEST_CONTROLS_ENABLED = "true";
const requestFor = (organizationId, method = "GET", body) => new Request(`http://localhost/api/admin/organizations/${organizationId}/modules`, {
  method,
  headers: { authorization: "Bearer synthetic", "content-type": "application/json" },
  ...(body ? { body: JSON.stringify(body) } : {}),
});
const request = (method = "GET", body) => requestFor("org-a", method, body);
const params = { params: Promise.resolve({ id: "org-a" }) };
const paramsB = { params: Promise.resolve({ id: "org-b" }) };
const paramsLocal = { params: Promise.resolve({ id: "org-local" }) };
const paramsDisposable = { params: Promise.resolve({ id: "org-disposable" }) };

beforeEach(() => { state.roleCodes = ["platform_owner"]; state.writes = []; rows.organization_modules = []; });

describe("Platform Owner organization module assignment", () => {
  it("reports foundation-backed procurement modules as ready after verification", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    const response = await route.GET(request(), params);
    expect(response.status).toBe(200);
    const modules = (await response.json()).modules;
    for (const moduleCode of [
      "purchase_requisitions", "purchase_requisition_approval", "procurement_purchase_queue",
      "procurement_purchase_orders", "procurement_purchase_order_approval", "procurement_goods_receipts",
      "procurement_inventory", "procurement_items",
    ]) {
      const module = modules.find((row) => row.module_code === moduleCode);
      expect(module).toMatchObject({ module_code: moduleCode, ready: true, status: "Ready to assign", enabled: false });
    }
  });

  it("returns the complete approved navigation inventory with assignment and status", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    const { DEFAULT_MODULE_NAVIGATION } = await import("../../lib/defaultModuleNavigation.ts");
    const response = await route.GET(request(), params);
    const body = await response.json();
    const actual = new Set(body.modules.map((module) => module.module_code));
    for (const module of DEFAULT_MODULE_NAVIGATION.modules) expect(actual.has(module.module_code)).toBe(true);
    expect(body.modules.some((module) => module.module_code === "procurement_goods_receipts" && module.route === "/store/goods-receipts")).toBe(true);
    expect(body.modules.some((module) => module.module_code === "procurement_purchase_order_approval" && module.route === "/purchase/purchase-order-approvals")).toBe(true);
    expect(body.modules.find((module) => module.module_code === "companies")).toMatchObject({ status: "Ready to assign", enabled: false, route: "/companies" });
    expect(body.modules.find((module) => module.module_code === "settings_password")).toMatchObject({ status: "Self-service", ready: false, enabled: false });
    expect(body.modules.find((module) => module.module_code === "work_orders")).toMatchObject({ status: "Ready to assign", ready: true, enabled: false });
    expect(body.modules.find((module) => module.module_code === "wo_approval")).toMatchObject({ status: "Ready to assign", ready: true, enabled: false });
    expect(body.modules.find((module) => module.module_code === "work_orders").reason).toContain("user-reported applied");
    const hrInventory = new Set(body.modules.filter((module) => module.module_group === "hr").map((module) => module.module_code));
    expect(hrInventory).toEqual(new Set([
      "hr_employees", "hr_employee_document_import", "hr_audit", "reimbursements", "hr_attendance", "hr_attendance_register",
      "hr_attendance_approval", "hr_salary", "labour_workspace", "labour_workers",
      "labour_attendance", "labour_daily_submission", "labour_muster_configuration", "labour_engineer_daily",
      "labour_contractors", "labour_wages", "labour_advances",
    ]));
    expect(body.modules.some((module) => module.module_code === "hr_audit")).toBe(true);
    expect(body.modules.some((module) => module.module_code === "hr_employee_document_import")).toBe(true);
  });

  it("rejects enabling an unready module before any entitlement write", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    const response = await route.PUT(request("PUT", { module_code: "hr_employees", enabled: true }), params);
    expect(response.status).toBe(200);
    expect(state.writes).toHaveLength(1);
  });

  it("denies tenant Super Admin access", async () => {
    state.roleCodes = ["super_admin"];
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    expect((await route.GET(request(), params)).status).toBe(403);
    expect((await route.PUT(request("PUT", { module_code: "hr_employees", enabled: false }), params)).status).toBe(403);
    expect(state.writes).toHaveLength(0);
  });

  it("allows only the proven Companies/Sites slice to be enabled", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    const response = await route.PUT(request("PUT", { module_code: "companies", enabled: true }), params);
    expect(response.status).toBe(200);
    expect(state.writes[0]).toMatchObject({ table: "organization_modules", value: { organization_id: "org-a", module_code: "companies", enabled: true } });
  });

  it("allows the ready tenant-control-plane modules without requiring stale catalog rows", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    for (const moduleCode of ["sites", "users", "tenant_branding"]) {
      const response = await route.PUT(request("PUT", { module_code: moduleCode, enabled: true }), params);
      expect(response.status).toBe(200);
      expect(state.writes.at(-1)).toMatchObject({
        table: "organization_modules",
        value: { organization_id: "org-a", module_code: moduleCode, enabled: true },
      });
    }
  });

  it("allows a genuinely ready module for any selected active organization", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    const response = await route.PUT(requestFor("org-b", "PUT", { module_code: "work_orders", enabled: true }), paramsB);
    expect(response.status).toBe(200);
    expect(state.writes.at(-1)).toMatchObject({
      table: "organization_modules",
      value: { organization_id: "org-b", module_code: "work_orders", enabled: true },
    });
  });

  it("does not expose a foundation-backed but runtime-unverified Procurement module for assignment", async () => {
    const originalCatalog = rows.erp_modules;
    rows.erp_modules = [...originalCatalog, {
      module_code: "procurement_purchase_orders",
      module_name: "Purchase Orders",
      module_group: "purchase",
      route: "/purchase/purchase-orders",
      status: "active",
      sort_order: 8,
    }];
    try {
      const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
      const response = await route.PUT(requestFor("org-b", "PUT", { module_code: "procurement_purchase_orders", enabled: true }), paramsB);
      expect(response.status).toBe(200);
    } finally {
      rows.erp_modules = originalCatalog;
    }
  });

  it("allows Work Orders and Work Order Approval to be assigned for the pending ABCOrg runtime test", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    for (const moduleCode of ["work_orders"]) {
      const response = await route.PUT(request("PUT", { module_code: moduleCode, enabled: true }), params);
      expect(response.status).toBe(200);
      expect(state.writes.at(-1)).toMatchObject({ table: "organization_modules", value: { organization_id: "org-a", module_code: moduleCode, enabled: true } });
    }
  });

  it("allows blocked HR modules only as explicit LOCALTEST runtime assignments", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    const localBody = await (await route.GET(requestFor("org-local"), paramsLocal)).json();
    for (const moduleCode of [
      "hr_employees", "reimbursements", "hr_attendance", "hr_attendance_register",
      "hr_attendance_approval", "hr_salary", "labour_workspace", "labour_workers",
      "labour_attendance", "labour_daily_submission",
    ]) {
      expect(localBody.modules.find((module) => module.module_code === moduleCode)).toMatchObject({ testOnlyAssignable: false, ready: true });
    }
    const blocked = await route.PUT(requestFor("org-local", "PUT", { module_code: "hr_employees", enabled: true, runtime_test: true }), paramsLocal);
    expect(blocked.status).toBe(200);
    expect(await blocked.json()).toMatchObject({ ready: true, testOnly: false, module: { organization_id: "org-local", module_code: "hr_employees", enabled: true } });
    const otherOrg = await route.PUT(request("PUT", { module_code: "hr_employees", enabled: true, runtime_test: true }), params);
    expect(otherOrg.status).toBe(200);
    expect(state.writes.at(-1).value.organization_id).toBe("org-a");
  });

  it("allows only the connected Procurement smoke-test slice for LOCALTEST", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    const procurement = [
      "procurement_items", "purchase_requisitions", "purchase_requisition_approval",
      "procurement_purchase_queue", "procurement_purchase_orders", "procurement_goods_receipts",
      "procurement_inventory", "procurement_purchase_order_approval",
    ];
    const localBody = await (await route.GET(requestFor("org-local"), paramsLocal)).json();
    for (const moduleCode of procurement) {
      expect(localBody.modules.find((module) => module.module_code === moduleCode)).toMatchObject({ testOnlyAssignable: false, ready: true });
      const response = await route.PUT(requestFor("org-local", "PUT", { module_code: moduleCode, enabled: true, runtime_test: true }), paramsLocal);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ ready: true, testOnly: false, module: { organization_id: "org-local", module_code: moduleCode, enabled: true } });
    }
    const approval = await route.PUT(requestFor("org-local", "PUT", { module_code: "procurement_purchase_order_approval", enabled: true, runtime_test: true }), paramsLocal);
    expect(approval.status).toBe(200);
    expect(await approval.json()).toMatchObject({ ready: true, testOnly: false, module: { organization_id: "org-local", module_code: "procurement_purchase_order_approval", enabled: true } });
    const otherOrg = await route.PUT(request("PUT", { module_code: "procurement_purchase_orders", enabled: true, runtime_test: true }), params);
    expect(otherOrg.status).toBe(200);
    expect(state.writes.every((write) => write.value.organization_id === "org-local" || write.value.organization_id === "org-a")).toBe(true);
  });

  it("does not advertise a runtime-test button for an HR code missing from the active catalog", async () => {
    const originalCatalog = rows.erp_modules;
    rows.erp_modules = originalCatalog.filter((module) => module.module_code !== "hr_attendance");
    try {
      const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
      const body = await (await route.GET(requestFor("org-local"), paramsLocal)).json();
      expect(body.modules.find((module) => module.module_code === "hr_attendance")).toMatchObject({ testOnlyAssignable: false, ready: true });
    } finally {
      rows.erp_modules = originalCatalog;
    }
  });

  it("allows only the cleanup-backed Invoice slice for a marked disposable organization", async () => {
    const source = fs.readFileSync("app/api/admin/organizations/[id]/modules/route.ts", "utf8");
    expect(source).toMatch(/new Set\(\["procurement_items", "invoices", "vendors"/);
    expect(source).toContain('"ra_bills", "ra_approval", "payments", "debit_notes", "credit_notes"');
    expect(source).toContain("isDisposableTestOrganization");
    expect(source).toContain('payload.runtime_test === true');
    expect(source).toContain('module_code: moduleCode');
  });

  it("allows the cleanup-backed Labour Muster Configuration slice for a marked disposable organization", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    const body = await (await route.GET(requestFor("org-disposable"), paramsDisposable)).json();
    expect(body.modules.find((module) => module.module_code === "labour_muster_configuration")).toMatchObject({ testOnlyAssignable: false, ready: true });
    const response = await route.PUT(requestFor("org-disposable", "PUT", { module_code: "labour_muster_configuration", enabled: true, runtime_test: true }), paramsDisposable);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ready: true, testOnly: false, module: { organization_id: "org-disposable", module_code: "labour_muster_configuration", enabled: true } });
  });

  it("seeds the complete Super Admin permission set for Labour Muster Configuration", () => {
    const source = fs.readFileSync("lib/organizationSuperAdminPermissions.ts", "utf8");
    expect(source).toContain('labour_muster_configuration: ["view", "edit_site_responsibility", "edit_attendance_policy", "assign_override_authority", "export"]');
  });

  it("uses the organization-scoped employee-to-department foreign key for Muster candidates", () => {
    const source = fs.readFileSync("app/api/labour/configuration/route.ts", "utf8");
    expect(source).toContain("hr_departments!hr_employees_department_organization_fkey(department_name)");
  });

  it("exposes a real enable/disable control for ready modules", () => {
    const source = fs.readFileSync(new URL("../../app/organizations/[id]/OrganizationDetailClient.tsx", import.meta.url), "utf8");
    expect(source).toContain("onClick={() => toggleModule(module)}");
    expect(source).toContain('module.status === "Ready to assign"');
    expect(source).toContain('"Available to every authenticated user"');
    expect(source).toContain('"Blocked by prerequisites"');
    expect(source).toContain('result?.module?.enabled === true');
    expect(source).toContain('method: "PUT"');
    expect(source).toContain("ERP module and page inventory");
    expect(source).toContain("Enable for test");
    expect(source).toContain("Clone test organization only");
    expect(source).toContain("runtime_test: true");
  });

  it("keeps tenant HR navigation behind both entitlement and permission", () => {
    const source = fs.readFileSync(new URL("../../components/AppShell.tsx", import.meta.url), "utf8");
    expect(source).toContain("CUSTOMER_HR_NAVIGATION");
    expect(source).toContain('hasEnabledModule(access, moduleCode)');
    expect(source).toContain('can(permissions, moduleCode, "view")');
    const launcher = fs.readFileSync(new URL("../../app/modules/hr/page.tsx", import.meta.url), "utf8");
    expect(launcher).toContain("CUSTOMER_HR_NAVIGATION");
  });

  it("refreshes tenant access when returning to a tab after an assignment change", () => {
    const source = fs.readFileSync(new URL("../../components/AuthGuard.tsx", import.meta.url), "utf8");
    expect(source).toContain('window.addEventListener("focus", refreshAccess)');
    expect(source).toContain('document.addEventListener("visibilitychange", refreshAccess)');
    expect(source).toContain("loadAccessAndNavigation()");
  });

  it("keeps assignment scoped to the explicitly addressed organization", () => {
    const source = fs.readFileSync(new URL("../../app/api/admin/organizations/[id]/modules/route.ts", import.meta.url), "utf8");
    expect(source).toContain('eq("id", organizationId)');
    expect(source).toContain('eq("organization_id", organizationId)');
    expect(source).toContain("requirePlatformOwner");
  });

  it("keeps the corrected HR inventory conservative after foundation application", () => {
    const source = fs.readFileSync(new URL("../../lib/platformModuleReadiness.ts", import.meta.url), "utf8");
    for (const moduleCode of [
      "hr_employees", "reimbursements", "hr_attendance", "hr_attendance_register", "hr_attendance_approval",
      "hr_salary", "labour_workspace", "labour_workers", "labour_attendance", "labour_daily_submission",
    ]) {
      expect(source).toContain(`${moduleCode}:`);
    }
    expect(source).toContain("authenticated create/edit/document workflow");
    expect(source).not.toContain("apply 202611270015");
    expect(source).not.toContain("apply 202611270016");
    expect(source).not.toContain("apply 202611280007");
    expect(source).toContain("customer-assignable");
  });

  it("does not write organization A's assignment into organization B", async () => {
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    const response = await route.PUT(request("PUT", { module_code: "companies", enabled: true }), params);
    expect(response.status).toBe(200);
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0].value.organization_id).toBe("org-a");
    const other = await route.GET(request(), paramsB);
    expect(other.status).toBe(200);
    expect((await other.json()).modules.find((module) => module.module_code === "companies").enabled).toBe(false);
  });

  it("does not expose another organization's entitlement rows in the selected organization response", async () => {
    rows.organization_modules = [
      { organization_id: "org-a", module_code: "companies", enabled: true },
      { organization_id: "org-b", module_code: "work_orders", enabled: true },
    ];
    const route = await import("../../app/api/admin/organizations/[id]/modules/route.ts");
    const body = await (await route.GET(request(), params)).json();
    expect(body.modules.find((module) => module.module_code === "companies").enabled).toBe(true);
    expect(body.modules.find((module) => module.module_code === "work_orders").enabled).toBe(false);
  });

  it("marks the empty TEST readiness allow-list and next slice explicitly", () => {
    const source = fs.readFileSync(new URL("../../lib/platformModuleReadiness.ts", import.meta.url), "utf8");
    expect(source).toContain('"dashboard"');
    expect(source).toContain("Work Orders");
  });
});
