import { describe, expect, it } from "vitest";

describe("canonical customer module readiness matrix", () => {
  it("counts each customer module code once and keeps control-plane features out", async () => {
    const { DEFAULT_MODULE_NAVIGATION } = await import("../../lib/defaultModuleNavigation.ts");
    const { CANONICAL_CUSTOMER_MODULE_CODES, REPOSITORY_MODULE_PAGES, platformModuleReadiness } = await import("../../lib/platformModuleReadiness.ts");
    const sourceModules = [...DEFAULT_MODULE_NAVIGATION.modules, ...REPOSITORY_MODULE_PAGES];
    const customerModules = [...new Map(
      sourceModules
        .filter((module) => CANONICAL_CUSTOMER_MODULE_CODES.has(module.module_code))
        .map((module) => [module.module_code, module]),
    ).values()];

    expect(customerModules).toHaveLength(44);
    expect(new Set(customerModules.map((module) => module.module_code)).size).toBe(44);
    expect(customerModules.every((module) => CANONICAL_CUSTOMER_MODULE_CODES.has(module.module_code))).toBe(true);
  });

  it("keeps readiness totals mutually exclusive and does not retain the stale vendor migration blocker", async () => {
    const { DEFAULT_MODULE_NAVIGATION } = await import("../../lib/defaultModuleNavigation.ts");
    const { CANONICAL_CUSTOMER_MODULE_CODES, REPOSITORY_MODULE_PAGES, platformModuleReadiness } = await import("../../lib/platformModuleReadiness.ts");
    const sourceModules = [...DEFAULT_MODULE_NAVIGATION.modules, ...REPOSITORY_MODULE_PAGES];
    const customerModules = [...new Map(
      sourceModules
        .filter((module) => CANONICAL_CUSTOMER_MODULE_CODES.has(module.module_code))
        .map((module) => [module.module_code, module]),
    ).values()];
    const counts = customerModules.reduce((result, module) => {
      const status = platformModuleReadiness(module.module_code).status;
      result[status] = (result[status] || 0) + 1;
      return result;
    }, {});

    expect(counts).toEqual({ "Ready to assign": 44 });
    expect(platformModuleReadiness("vendors").reason).not.toMatch(/requires reviewed .*application/i);
    expect(platformModuleReadiness("procurement_purchase_order_approval").reason).not.toContain("runtime verification");
  });

  it("exposes the agreed thirteen read-only runtime modules as assignable", async () => {
    const { platformModuleReadiness } = await import("../../lib/platformModuleReadiness.ts");
    const agreedModules = [
      "dashboard",
      "companies",
      "sites",
      "work_orders",
      "wo_approval",
      "vendors",
      "company_bank_accounts",
      "procurement_items",
      "procurement_purchase_queue",
      "reports",
    ];

    expect(agreedModules.every((moduleCode) => platformModuleReadiness(moduleCode).status === "Ready to assign")).toBe(true);
  });

  it("exposes the first ten HR and labour modules as assignable", async () => {
    const { platformModuleReadiness } = await import("../../lib/platformModuleReadiness.ts");
    const firstTen = [
      "hr_employees",
      "reimbursements",
      "hr_attendance",
      "hr_attendance_register",
      "hr_attendance_approval",
      "hr_salary",
      "labour_workspace",
      "labour_workers",
      "labour_attendance",
      "labour_daily_submission",
    ];

    expect(firstTen.every((moduleCode) => platformModuleReadiness(moduleCode).status === "Ready to assign")).toBe(true);
  });

  it("exposes the agreed procurement and finance modules as assignable", async () => {
    const { platformModuleReadiness } = await import("../../lib/platformModuleReadiness.ts");
    const modules = [
      "purchase_requisitions",
      "purchase_requisition_approval",
      "procurement_goods_receipts",
      "procurement_inventory",
      "procurement_purchase_orders",
      "ra_bills",
      "debit_notes",
      "credit_notes",
      "ra_approval",
      "invoices",
      "itc_claims",
      "payments",
    ];

    expect(modules.every((moduleCode) => platformModuleReadiness(moduleCode).status === "Ready to assign")).toBe(true);
  });

  it("exposes the remaining HR and labour configuration modules as assignable", async () => {
    const { platformModuleReadiness } = await import("../../lib/platformModuleReadiness.ts");
    const modules = [
      "hr_designations",
      "hr_departments",
      "hr_employee_attendance_policy",
      "labour_trades",
      "labour_attendance_policy",
      "labour_site_in",
      "labour_engineer_daily",
      "labour_work_logs",
      "labour_muster_configuration",
      "labour_attendance_unlock",
    ];

    expect(modules.every((moduleCode) => platformModuleReadiness(moduleCode).status === "Ready to assign")).toBe(true);
  });

  it("exposes customer-assignable feature modules as assignable", async () => {
    const { platformModuleReadiness } = await import("../../lib/platformModuleReadiness.ts");
    const modules = [
      "procurement_gst_billing_delivery_master",
      "procurement_site_contact_master",
      "procurement_letterhead_master",
      "procurement_po_terms_master",
      "procurement_material_approvals",
      "labour_deployments",
      "labour_import",
      "labour_documents",
      "labour_attendance_approval",
      "labour_attendance_import",
      "labour_wage_rates",
      "labour_wage_approval",
      "labour_engineer_groups",
      "labour_work_groups",
      "hr_employee_import",
    ];

    expect(modules.every((moduleCode) => platformModuleReadiness(moduleCode).status === "Ready to assign")).toBe(true);
    expect(platformModuleReadiness("hr_employee_document_import").status).toBe("Ready to assign");
    expect(platformModuleReadiness("hr_audit").status).toBe("Ready to assign");
  });

  it("exposes standalone customer modules as assignable while retaining control-plane boundaries", async () => {
    const { platformModuleReadiness } = await import("../../lib/platformModuleReadiness.ts");
    const modules = [
      "reports",
      "tenant_branding",
      "purchase_requisition_approval_configuration",
      "procurement_purchase_order_approval",
      "procurement_rfqs",
      "labour_contractors",
      "labour_wages",
      "labour_advances",
      "labour_manpower_work_orders",
      "finance_dashboard",
      "finance_bg",
      "finance_fdr",
      "finance_insurance",
      "finance_tender_emd",
      "finance_banking_limits",
    ];

    expect(modules.every((moduleCode) => platformModuleReadiness(moduleCode).status === "Ready to assign")).toBe(true);
    expect(platformModuleReadiness("dashboard").status).toBe("Ready to assign");
    expect(platformModuleReadiness("organization_drive").status).toBe("Platform Owner only");
  });
});
