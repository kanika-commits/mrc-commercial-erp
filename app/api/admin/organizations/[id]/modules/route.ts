import { NextResponse } from "next/server";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { CANONICAL_CUSTOMER_MODULE_CODES, CLONE_RUNTIME_TEST_MODULES, CLONE_RUNTIME_TEST_ORGANIZATION_CODE, CLONE_RUNTIME_TEST_PROCUREMENT_ORGANIZATION_CODE, CLONE_RUNTIME_TEST_PROCUREMENT_MODULES, MODULE_PARENT_CODES, PLATFORM_CONTROL_PLANE_MODULES, REPOSITORY_MODULE_PAGES, SHARED_MASTER_PARENT_CODES, platformModuleReadiness } from "@/lib/platformModuleReadiness";
import { DEFAULT_MODULE_NAVIGATION } from "@/lib/defaultModuleNavigation";
import { previewTestControlsEnabled } from "@/lib/previewTestControls";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = { params: Promise<{ id: string }> };

// Disposable runtime tests remain opt-in, clone-flagged, and organization
// marked. Keep this list deliberately narrow: each entry must have an
// exact-run cleanup path before it can be enabled for the disposable shell.
const DISPOSABLE_TEST_MODULES = new Set(["procurement_items", "invoices", "vendors", "procurement_site_contact_master", "purchase_requisition_approval_configuration"]);
const SOURCE_BACKED_ASSIGNABLE_MODULES = new Set([
  "ra_bill_forms", "work_order_forms", "labour_engineer_daily", "work_order_item_masters",
  "procurement_gst_billing_delivery_master", "procurement_site_contact_master",
  "procurement_letterhead_master", "procurement_po_terms_master", "labour_contractors",
  "labour_wages", "labour_advances", "labour_site_in",
]);
for (const moduleCode of [
  "ra_bills", "ra_approval", "payments", "debit_notes", "credit_notes",
  "hr_employees", "reimbursements", "hr_attendance", "hr_attendance_register", "hr_attendance_approval", "hr_salary",
  "hr_employee_attendance_policy", "hr_departments", "hr_designations",
  "labour_workspace", "labour_workers", "labour_attendance", "labour_daily_submission",
  "labour_muster_configuration", "labour_trades", "labour_contractors", "labour_attendance_unlock", "company_bank_accounts",
]) DISPOSABLE_TEST_MODULES.add(moduleCode);
const DISPOSABLE_TESTS_ENABLED = process.env.SITEQUBE_DISPOSABLE_TESTS_ENABLED === "true";

function isDisposableTestOrganization(row: any) {
  return DISPOSABLE_TESTS_ENABLED
    && /^SITEQUBE_TEST_[A-Z0-9_-]+$/.test(String(row?.code || ""))
    && row?.is_disposable_test === true
    && row?.disposable_test_status === "active"
    && typeof row?.disposable_test_run_id === "string"
    && row.disposable_test_run_id.length > 0;
}

async function loadOrganization(admin: ReturnType<typeof platformAdminClient>, organizationId: string) {
  const base = await admin
    .from("organizations")
    .select("id,name,code,status")
    .eq("id", organizationId)
    .eq("status", "active")
    .maybeSingle();
  if (base.error) throw base.error;
  const disposableSchemaOptIn = previewTestControlsEnabled() || process.env.SITEQUBE_DISPOSABLE_TESTS_ENABLED === "true";
  if (!base.data || !disposableSchemaOptIn) return base.data;

  // Disposable markers are Preview-only optional schema. Production must not
  // fail merely because the legacy organizations table does not contain them.
  const marker = await admin
    .from("organizations")
    .select("is_disposable_test,disposable_test_run_id,disposable_test_status")
    .eq("id", organizationId)
    .maybeSingle();
  if (marker.error && !["42703", "42P01", "PGRST204", "PGRST205"].includes(marker.error.code || "")) {
    throw marker.error;
  }
  return { ...base.data, ...(marker.data || {}) };
}

export async function GET(request: Request, { params }: Params) {
  try {
    const auth = await requirePlatformOwner(request);
    if ("response" in auth) return auth.response;

    const { id: organizationId } = await params;
    const admin = platformAdminClient();
    const [organization, catalogResult, assignedResult] = await Promise.all([
      loadOrganization(admin, organizationId),
      admin.from("erp_modules").select("module_code,module_name,module_group,route,status,sort_order").eq("status", "active").order("sort_order"),
      admin.from("organization_modules").select("module_code,enabled").eq("organization_id", organizationId),
    ]);
    if (!organization) return NextResponse.json({ error: "Organization was not found or is inactive." }, { status: 404 });
    const organizationRow = organization;
    if (catalogResult.error) throw catalogResult.error;
    if (assignedResult.error) throw assignedResult.error;

    const catalogByCode = new Map((catalogResult.data || []).map((module: any) => [module.module_code, module]));
    const sourceModules = [...DEFAULT_MODULE_NAVIGATION.modules, ...REPOSITORY_MODULE_PAGES];
    const sourceByKey = new Map(sourceModules.map((module: any) => [`${module.module_code}::${module.route || ""}`, module]));
    const catalog = Array.from(sourceByKey.values()).map((module: any) => ({ ...module, ...(catalogByCode.get(module.module_code) || {}) }));
    if (!catalog.some((module: any) => module.module_code === "procurement_site_contact_master")) {
      catalog.push({
        module_code: "procurement_site_contact_master",
        module_name: "Site Contacts",
        module_group: "settings",
        route: "/settings/purchase-order-masters/site-contacts",
        status: "active",
        sort_order: 61,
      });
    }
    if (!catalog.some((module: any) => module.module_code === "labour_site_in")) {
      catalog.push({
        module_code: "labour_site_in",
        module_name: "Site-In",
        module_group: "labour_management",
        route: "/labour/site-in",
        status: "active",
        sort_order: 72,
      });
    }
    for (const databaseModule of catalogResult.data || []) {
      if (!catalog.some((module: any) => module.module_code === databaseModule.module_code)) catalog.push(databaseModule);
    }
    for (const controlPlaneModule of PLATFORM_CONTROL_PLANE_MODULES) {
      if (!catalog.some((module: any) => module.module_code === controlPlaneModule.module_code)) catalog.push(controlPlaneModule);
    }
    const assigned = new Map((assignedResult.data || []).map((row: any) => [row.module_code, row.enabled === true]));
    const isCloneRuntimeTestOrganization = organizationRow.code === CLONE_RUNTIME_TEST_ORGANIZATION_CODE;
    const isDisposableTest = isDisposableTestOrganization(organizationRow);
    const modules = catalog.map((module: any) => {
      const readiness = platformModuleReadiness(module.module_code);
      const isActiveCatalogModule = catalogByCode.has(module.module_code) || module.module_code === "procurement_site_contact_master" || SOURCE_BACKED_ASSIGNABLE_MODULES.has(module.module_code);
      const isSourceBackedCloneModule = module.module_code === "labour_wages"
        && (organizationRow.code === CLONE_RUNTIME_TEST_ORGANIZATION_CODE
          || organizationRow.code === CLONE_RUNTIME_TEST_PROCUREMENT_ORGANIZATION_CODE);
      const isControlPlaneModule = PLATFORM_CONTROL_PLANE_MODULES.some((item) => item.module_code === module.module_code);
      const testOnlyAssignable = ((isCloneRuntimeTestOrganization
        && (isActiveCatalogModule || isSourceBackedCloneModule)
        && CLONE_RUNTIME_TEST_MODULES.has(module.module_code)
        && readiness.status === "Blocked")
        || (organizationRow.code === CLONE_RUNTIME_TEST_PROCUREMENT_ORGANIZATION_CODE
          && isActiveCatalogModule
          && CLONE_RUNTIME_TEST_PROCUREMENT_MODULES.has(module.module_code)
          && readiness.status === "Blocked")
        || (isDisposableTest && isActiveCatalogModule && DISPOSABLE_TEST_MODULES.has(module.module_code) && readiness.status === "Blocked"));
      return {
        ...module,
        presentationKind: MODULE_PARENT_CODES[module.module_code] ? "feature" : "module",
        parentModuleCode: MODULE_PARENT_CODES[module.module_code] || null,
        sharedParentModuleCodes: SHARED_MASTER_PARENT_CODES[module.module_code] || [],
        enabled: assigned.get(module.module_code) === true,
        ...readiness,
        assignmentSupported: isActiveCatalogModule || isControlPlaneModule || isSourceBackedCloneModule,
        testOnlyAssignable: previewTestControlsEnabled() && testOnlyAssignable,
        testOnlyAssignment: previewTestControlsEnabled() && testOnlyAssignable && assigned.get(module.module_code) === true,
      };
    });
    return NextResponse.json({ organization: organizationRow, modules });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Could not load organization modules." }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: Params) {
  try {
    const auth = await requirePlatformOwner(request);
    if ("response" in auth) return auth.response;

    const { id: organizationId } = await params;
    const payload = await request.json().catch(() => ({}));
    if (payload.runtime_test === true && !previewTestControlsEnabled()) {
      return NextResponse.json({ error: "Clone Preview test controls are disabled in this environment." }, { status: 404 });
    }
    const moduleCode = String(payload.module_code || "").trim();
    const enabled = payload.enabled === true;
    if (!moduleCode || typeof payload.enabled !== "boolean") {
      return NextResponse.json({ error: "module_code and enabled are required." }, { status: 400 });
    }
    const isControlPlaneModule = PLATFORM_CONTROL_PLANE_MODULES.some((module) => module.module_code === moduleCode);
    if (!CANONICAL_CUSTOMER_MODULE_CODES.has(moduleCode) && !MODULE_PARENT_CODES[moduleCode] && !isControlPlaneModule) {
      return NextResponse.json({ error: `Module is outside the canonical customer-module inventory: ${moduleCode}.` }, { status: 409 });
    }
    const requestedActions = payload.action_codes === undefined
      ? undefined
      : Array.isArray(payload.action_codes)
        ? payload.action_codes.map((action: unknown) => String(action).trim()).filter(Boolean)
        : null;
    if (requestedActions === null) {
      return NextResponse.json({ error: "action_codes must be an array when provided." }, { status: 400 });
    }

    const admin = platformAdminClient();
    const organizationRow = await loadOrganization(admin, organizationId);
    if (!organizationRow) return NextResponse.json({ error: "Organization was not found or is inactive." }, { status: 404 });

    const catalog = await admin.from("erp_modules").select("module_code").eq("module_code", moduleCode).eq("status", "active").maybeSingle();
    if (catalog.error) throw catalog.error;
    // These tenant-control-plane modules are source-backed and intentionally
    // available even when an older TEST catalog seed predates their catalog
    // rows. Business modules still require an active erp_modules row.
    const isSourceBackedDisposableModule = moduleCode === "procurement_site_contact_master";
    const isSourceBackedAssignableModule = SOURCE_BACKED_ASSIGNABLE_MODULES.has(moduleCode);
    const isSourceBackedCloneModule = moduleCode === "labour_wages"
      && (organizationRow.code === CLONE_RUNTIME_TEST_ORGANIZATION_CODE
        || organizationRow.code === CLONE_RUNTIME_TEST_PROCUREMENT_ORGANIZATION_CODE);
    if (!catalog.data && !isControlPlaneModule && !isSourceBackedDisposableModule && !isSourceBackedAssignableModule && !isSourceBackedCloneModule) return NextResponse.json({ error: `Module is not an active catalog module: ${moduleCode}.` }, { status: 404 });

    const readiness = platformModuleReadiness(moduleCode);
    const isCloneRuntimeTestAssignment = enabled && !readiness.ready && ((organizationRow.code === CLONE_RUNTIME_TEST_ORGANIZATION_CODE && CLONE_RUNTIME_TEST_MODULES.has(moduleCode)) || (organizationRow.code === CLONE_RUNTIME_TEST_PROCUREMENT_ORGANIZATION_CODE && CLONE_RUNTIME_TEST_PROCUREMENT_MODULES.has(moduleCode))) && payload.runtime_test === true;
    const isDisposableTestAssignment = enabled && !readiness.ready && isDisposableTestOrganization(organizationRow) && DISPOSABLE_TEST_MODULES.has(moduleCode) && payload.runtime_test === true;
    if (enabled && !readiness.ready) {
      if (!isCloneRuntimeTestAssignment && !isDisposableTestAssignment) {
        return NextResponse.json({ error: readiness.reason, module_code: moduleCode, ready: false }, { status: 409 });
      }
    }

    const result = await admin.from("organization_modules").upsert(
      { organization_id: organizationId, module_code: moduleCode, enabled },
      { onConflict: "organization_id,module_code" },
    ).select("module_code,enabled").single();
    if (result.error) throw result.error;
    return NextResponse.json({ module: result.data, ready: readiness.ready, testOnly: isCloneRuntimeTestAssignment || isDisposableTestAssignment });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Could not update organization module." }, { status: 500 });
  }
}
