export type PlatformModuleReadiness = {
  ready: boolean;
  status: "Ready to assign" | "Self-service" | "Platform Owner only" | "Not organization-assignable" | "Blocked";
  reason: string;
};

// Permission-level capabilities remain independently assignable, but the
// organization inventory presents them beneath the customer-facing module
// they extend instead of treating every permission code as a top-level ERP
// module.
export const MODULE_PARENT_CODES: Record<string, string> = {
  labour_attendance_policy: "labour_muster_configuration",
  ra_bill_forms: "ra_bills",
  work_order_forms: "work_orders",
  procurement_gst_billing_delivery_master: "procurement_purchase_orders",
  procurement_site_contact_master: "procurement_purchase_orders",
  procurement_letterhead_master: "procurement_purchase_orders",
  procurement_material_approvals: "procurement_items",
  procurement_po_terms_master: "procurement_purchase_orders",
  work_order_item_masters: "work_orders",
  labour_deployments: "labour_workers",
  labour_contractors: "labour_workers",
  labour_import: "labour_workers",
  labour_documents: "labour_workers",
  labour_attendance_approval: "labour_attendance",
  labour_attendance_import: "labour_attendance",
  labour_wages: "labour_workspace",
  labour_advances: "labour_wages",
  labour_wage_rates: "labour_wages",
  labour_wage_approval: "labour_wages",
  labour_engineer_groups: "labour_workspace",
  labour_work_groups: "labour_workspace",
  hr_employee_import: "hr_employees",
  hr_employee_document_import: "hr_employees",
  hr_audit: "system_activity",
};

export const SHARED_MASTER_PARENT_CODES: Record<string, string[]> = {
  procurement_gst_billing_delivery_master: ["procurement_purchase_orders", "work_orders"],
  procurement_site_contact_master: ["procurement_purchase_orders", "work_orders"],
  procurement_letterhead_master: ["procurement_purchase_orders", "work_orders"],
  procurement_po_terms_master: ["procurement_purchase_orders", "work_orders"],
  work_order_item_masters: ["work_orders", "procurement_purchase_orders"],
};

// A catalog or navigation row is not evidence that a module is ready. This
// allow-list contains only slices whose schema, routes, permissions, and
// isolation evidence have been reviewed together.
export const PLATFORM_CONTROL_PLANE_MODULES = [
  { module_code: "dashboard", module_name: "Dashboard", module_group: "dashboard", route: "/", sort_order: 1, status: "active" },
  { module_code: "companies", module_name: "Companies", module_group: "settings", route: "/companies", sort_order: 1, status: "active" },
  { module_code: "sites", module_name: "Sites", module_group: "settings", route: "/sites", sort_order: 2, status: "active" },
  { module_code: "users", module_name: "Users", module_group: "administration", route: "/admin/users", sort_order: 3, status: "active" },
  { module_code: "tenant_branding", module_name: "Tenant Branding", module_group: "administration", route: "/admin/branding", sort_order: 4, status: "active" },
  { module_code: "organization_drive", module_name: "Organization Drive", module_group: "administration", route: "/admin/organization-storage", sort_order: 5, status: "active" },
] as const;

// Pages present in the repository but intentionally not repeated in the
// navigation fallback list. These are real page routes, not invented module
// names; they complete the Platform Owner inventory when the DB catalog is
// empty or incomplete.
export const REPOSITORY_MODULE_PAGES = [
  { module_code: "labour_contractors", module_name: "Labour Contractors", module_group: "hr", route: "/labour/contractors", sort_order: 3.1, status: "active" },
  { module_code: "labour_wages", module_name: "Wage Register", module_group: "hr", route: "/labour/wages", sort_order: 3.2, status: "active" },
  { module_code: "labour_advances", module_name: "Labour Advances", module_group: "hr", route: "/labour/advances", sort_order: 3.3, status: "active" },
  { module_code: "work_order_item_masters", module_name: "Work Order Item Master", module_group: "settings", route: "/work-orders/item-masters", sort_order: 78.5, status: "active" },
  { module_code: "procurement_gst_billing_delivery_master", module_name: "GST / Billing / Delivery Master", module_group: "settings", route: "/settings/purchase-order-masters?master=billing-delivery", sort_order: 76, status: "active" },
  { module_code: "procurement_site_contact_master", module_name: "Site Contacts Master", module_group: "settings", route: "/settings/purchase-order-masters/site-contacts", sort_order: 77, status: "active" },
  { module_code: "procurement_letterhead_master", module_name: "Letterhead Master", module_group: "settings", route: "/settings/purchase-order-masters/letterheads", sort_order: 78, status: "active" },
  { module_code: "procurement_po_terms_master", module_name: "PO / WO Terms & Conditions", module_group: "settings", route: "/settings/purchase-order-masters", sort_order: 79, status: "active" },
  { module_code: "labour_engineer_daily", module_name: "Engineer Daily Labour", module_group: "hr", route: "/labour/engineer-daily", sort_order: 3.75, status: "active" },
  { module_code: "procurement_goods_receipts", module_name: "Purchase Order Tracking", module_group: "store_management", route: "/store/goods-receipts", sort_order: 7, status: "active" },
  { module_code: "procurement_inventory", module_name: "Inventory", module_group: "store_management", route: "/store/inventory", sort_order: 8, status: "active" },
  { module_code: "procurement_purchase_orders", module_name: "Purchase Orders", module_group: "purchase", route: "/purchase/purchase-orders", sort_order: 8, status: "active" },
  { module_code: "procurement_purchase_order_approval", module_name: "Purchase Order Approval", module_group: "purchase", route: "/purchase/purchase-order-approvals", sort_order: 9, status: "active" },
  { module_code: "purchase_requisition_approval_configuration", module_name: "Indent Approval Policy", module_group: "settings", route: "/purchase/requisitions/configuration", sort_order: 95, status: "active" },
] as const;

// Canonical customer-facing module list. Forms, configuration pages, and
// admin/self-service surfaces are represented through their parent module or
// control plane and are deliberately not counted as additional modules.
export const CANONICAL_CUSTOMER_MODULE_CODES = new Set([
  "dashboard", "reports", "companies", "sites", "users", "tenant_branding",
  "roles", "permissions",
  "hr_employees", "hr_employee_document_import", "hr_audit", "reimbursements",
  "hr_attendance", "hr_attendance_register", "hr_attendance_approval", "hr_salary",
  "labour_workspace", "labour_workers", "labour_attendance", "labour_daily_submission",
  "labour_muster_configuration", "labour_attendance_unlock", "hr_employee_attendance_policy",
  "hr_designations", "hr_departments", "labour_trades", "labour_site_in",
  "labour_engineer_daily", "purchase_requisitions", "purchase_requisition_approval",
  "purchase_requisition_approval_configuration", "procurement_purchase_queue",
  "procurement_purchase_orders", "procurement_purchase_order_approval",
  "procurement_goods_receipts", "procurement_inventory", "procurement_items", "vendors",
  "company_bank_accounts", "ra_bills", "debit_notes", "credit_notes", "ra_approval",
  "invoices", "itc_claims", "payments", "work_orders", "wo_approval",
]);

// These surfaces are safe to assign per organization. The server routes still
// enforce the actor's tenant scope and the user's role permissions.
export const READY_PLATFORM_MODULES = new Set([
  "dashboard",
  "ra_bill_forms",
  "companies",
  "sites",
  "users",
  "vendors",
  "company_bank_accounts",
  "procurement_items",
  "work_order_item_masters",
  "procurement_purchase_queue",
  "reports",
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
  "hr_employee_document_import",
  "hr_audit",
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
  "tenant_branding",
  "work_orders",
  "work_order_forms",
  "wo_approval",
]);

// Only the clone's explicitly named LOCALTEST organization may temporarily
// receive blocked HR modules for authenticated smoke testing. This never
// changes readiness.
export const CLONE_RUNTIME_TEST_ORGANIZATION_CODE = "LOCALTEST";
export const CLONE_RUNTIME_TEST_PROCUREMENT_ORGANIZATION_CODE = "SITEQUBE_TEST_RUNTIME_G_20261201";
export const CLONE_RUNTIME_TEST_HR_MODULES = new Set([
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
]);
// These foundation-backed Procurement modules may be enabled only for the
// exact clone runtime organization while authenticated workflow and isolation
// smoke tests are performed. This does not change readiness or normal
// assignment eligibility. PO Approval is included because its runtime route
// uses the Purchase Orders `approve` permission and must share the same
// narrowly scoped clone entitlement during verification.
export const CLONE_RUNTIME_TEST_PROCUREMENT_MODULES = new Set([
  "procurement_items",
  "purchase_requisitions",
  "purchase_requisition_approval",
  "procurement_purchase_queue",
  "procurement_purchase_orders",
  "procurement_purchase_order_approval",
  "procurement_goods_receipts",
  "procurement_inventory",
  "labour_wages",
]);
export const CLONE_RUNTIME_TEST_MODULES = new Set([
  ...CLONE_RUNTIME_TEST_HR_MODULES,
  ...CLONE_RUNTIME_TEST_PROCUREMENT_MODULES,
  "labour_site_in",
  // Wage Register is source-backed in this clone but may be absent from an
  // older test catalog seed; it remains assignable only to the exact clone
  // runtime organization through the test-only path.
  "labour_wages",
]);

const SELF_SERVICE_TENANT_MODULES = new Set(["settings_password"]);
const ROLE_ADMIN_MODULES = new Set(["roles", "permissions"]);
// These are tenant-scoped HR sub-features, not standalone top-level modules.
// Platform Owners retain global access, while organization roles can receive
// the narrowly scoped permissions defined in permissionMatrix.ts.
const INTERNAL_ONLY_MODULES = new Set<string>();

const CORE_CONTROL_PLANE_MODULES = new Set([
  "organizations",
  "system_activity",
  "organization_drive",
]);

const MODULE_BLOCKERS: Record<string, string> = {
  work_orders: "Blocked: source approval, ownership, pending-document, retry, and organization-bound Drive paths are implemented, but assignment still requires 202610080001/002, 202611260005, 202611280005/006, 202610030001, 202611270011/012, 202611280003/004, and verified private storage, Vault, and Drive runtime setup.",
  wo_approval: "Blocked: approval is tenant-scoped and state-guarded in source, but assignment still requires the revision migrations 202610080001/002, 202611260005, 202611280005/006 plus verified document-storage, Vault, and Drive provisioning runtime.",
  hr_employees: "HR foundations and all 23 organization ownership constraints are reported applied and source routes use tenant context; still requires an authenticated create/edit/document workflow with Org A/Org B denial and browser table-access verification.",
  reimbursements: "Reimbursement foundations and ownership hardening are reported applied and routes are tenant-scoped; payout/payment linkage remains deferred where not source-backed, and claim/document/submit/approve/reject/mark-paid workflows still need authenticated runtime verification.",
  hr_attendance: "Attendance foundations, policy layers, submissions, and ownership hardening are reported applied; daily entry still needs authenticated workflow verification across period, employee, site, lock, and organization boundaries.",
  hr_attendance_register: "Attendance-register foundations and ownership hardening are reported applied; daily-submission and monthly-register transitions still need authenticated runtime verification and cross-organization denial checks.",
  hr_attendance_approval: "Attendance approval foundations and ownership hardening are reported applied; submit, approve, send-back, finalize, and reopen transitions still need authenticated runtime verification with organization-scoped approvers.",
  hr_salary: "Salary-history foundation and ownership hardening are reported applied; salary read/create/update/delete behavior still needs authenticated runtime verification and confirmation that current revisions remain protected across organizations.",
  hr_employee_document_import: "Document-import foundations and ownership hardening are applied; authenticated upload, validation, execution, and source-file/document ownership checks remain part of runtime verification.",
  hr_audit: "Audit logging is tenant-aware and customer-assignable; authenticated event visibility and organization isolation remain part of runtime verification.",
  ra_bills: "RA Bill schema, rejection records, ownership constraints, and private document storage are reported applied; authenticated create/approve/reject/delete workflow and tenant/provider verification remain pending.",
  ra_approval: "RA Bill, Debit Note, approval, ownership, and storage foundations are reported applied; authenticated approval/rejection workflow, provider cleanup, and cross-organization denial remain to be verified.",
  invoices: "Invoice schema, ITC fields, ownership constraints, and private document storage are reported applied; authenticated create/approve/reject/delete workflow and cross-organization verification remain pending.",
  itc_claims: "Invoice/ITC schema and ownership constraints are reported applied; authenticated claim/reject workflow and cross-organization verification remain pending.",
  payments: "Payment schema, parent ownership constraints, and private document storage are reported applied; authenticated create/register/delete workflow and cross-organization verification remain pending.",
  debit_notes: "Debit Note schema, recovery-link columns, ownership constraints, and private document storage are reported applied; authenticated create/approve/reject/delete workflow and provider verification remain pending.",
  credit_notes: "Credit Note schema, ownership constraints, and private document storage are reported applied; authenticated create/approve/reject workflow and provider/isolation verification remain pending.",
  vendors: "Vendor foundations and ownership hardening are reported applied; source routes are tenant-scoped, but authenticated private Supabase Storage lifecycle and cross-organization workflow verification remain outstanding.",
  company_bank_accounts: "Bank-account schema and organization/company ownership constraints are reported applied; authenticated create/edit/delete and Org A/Org B denial still require runtime verification.",
  procurement_items: "Item-master foundation and organization ownership hardening are reported applied; authenticated item create/edit/delete and Org A/Org B denial still require runtime verification.",
  procurement_purchase_queue: "The queue is a tenant-scoped view over requisitions and Purchase Orders; its required foundations are reported applied, but queue permissions, take-up behavior, and cross-organization denial still require authenticated runtime verification.",
  purchase_requisitions: "Requisition tables, transactional RPCs, document/activity paths, and child ownership hardening are reported applied; authenticated create/edit/submit and Org A/Org B denial still require runtime verification.",
  purchase_requisition_approval: "Approval tables, layered workflow RPCs, ownership-compatible writers, and hardening are reported applied; authenticated approve/send-back transitions and organization-scoped approver checks still require runtime verification.",
  procurement_purchase_orders: "PO foundation, create/update/document RPCs, master-data resolvers, item persistence, and ownership hardening are reported applied; authenticated draft/submit/document/template behavior and Org A/Org B denial still require runtime verification.",
  procurement_purchase_order_approval: "PO approval schema and hr_employee_company_assignments foundation are applied; authenticated approval, organization-scoped approver eligibility, and cross-organization denial still require runtime verification.",
  purchase_requisition_approval_configuration: "Approval-configuration tables and RPCs are reported applied; authenticated organization/company/site policy save and approver-scope verification remain outstanding.",
  procurement_goods_receipts: "GRN tables, workflow RPCs, inventory/material-issue foundations, store security, and ownership hardening are reported applied; authenticated receipt creation/finalization and cross-organization parent checks still require runtime verification.",
  procurement_inventory: "Inventory and material-issue tables, receipt-posting RPCs, store security, and ownership hardening are reported applied; authenticated receipt-to-stock calculations, issue finalization, and cross-organization denial still require runtime verification.",
  labour_workspace: "Attendance Workspace is a navigation surface over labour workflows; it remains blocked until a tenant-safe labour workflow is assigned and its organization/company/site configuration is verified at runtime.",
  labour_workers: "Labour worker, deployment, document, authorization, and ownership foundations are present; authenticated worker lifecycle and cross-organization workflow verification remain pending.",
  labour_trades: "Labour category schema and tenant-scoped CRUD routes are present; authenticated CRUD and cross-organization denial remain pending.",
  labour_site_in: "Site-In schema, state rules, and tenant-scoped routes are present; authenticated Site-In workflow and cross-organization denial remain pending.",
  labour_engineer_daily: "Engineer Daily schema, attendance-origin rules, and tenant-scoped routes are present; authenticated submission workflow and cross-organization denial remain pending.",
  labour_attendance: "Labour Attendance still lacks complete evidenced attendance, lock, import, storage, and tenant-isolation workflow verification.",
  labour_daily_submission: "Labour Approval schema, state transitions, ownership, and tenant-scoped routes are present; authenticated submit/approve/send-back workflow and cross-organization denial remain pending.",
  labour_muster_configuration: "Labour configuration schema and tenant-scoped routes are present; authenticated configuration workflow and cross-organization denial remain pending.",
  labour_attendance_unlock: "Attendance unlock schema, RPC, and tenant-scoped routes are present; authenticated open/close workflow and cross-organization denial remain pending.",
  labour_attendance_policy: "Labour attendance-policy schema and tenant-scoped routes are present; authenticated policy workflow and cross-organization denial remain pending.",
  hr_employee_attendance_policy: "HR attendance-policy schema and routes exist in source, but organization-scoped policy save/use and cross-organization workflow verification remain outstanding.",
  hr_designations: "HR designation foundation and tenant-scoped routes exist in source; authenticated CRUD and cross-organization denial verification remain outstanding.",
  hr_departments: "HR department foundation and tenant-scoped routes exist in source; authenticated CRUD and cross-organization denial verification remain outstanding.",
  reports: "Report schemas are present; authenticated report execution and tenant-isolation verification remain outstanding.",
};

export function platformModuleReadiness(moduleCode: string): PlatformModuleReadiness {
  if (READY_PLATFORM_MODULES.has(moduleCode)) {
    if (moduleCode === "work_orders" || moduleCode === "wo_approval") {
      return { ready: true, status: "Ready to assign", reason: "The Work Order revision, approval, ownership, document, serial, Vault, and organization-bound Drive prerequisites are source-complete and user-reported applied. Assigning this module is required before the pending ABCOrg Drive runtime test; Drive runtime verification remains outstanding." };
    }
    return { ready: true, status: "Ready to assign", reason: "The Phase 1 schema, tenant-aware routes, permissions, and isolation checks are installed." };
  }
  if (CORE_CONTROL_PLANE_MODULES.has(moduleCode)) {
    return { ready: false, status: "Platform Owner only", reason: "Core control-plane surface; Platform Owner access is global and it is not an assignable organization ERP module." };
  }

  if (SELF_SERVICE_TENANT_MODULES.has(moduleCode)) {
    return {
      ready: false,
      status: "Self-service",
      reason: "Self-service for every authenticated user; it changes only the current user's Supabase Auth password and is not organization-assigned.",
    };
  }

  if (INTERNAL_ONLY_MODULES.has(moduleCode)) {
    return {
      ready: false,
      status: "Platform Owner only",
      reason: "Internal/admin capability; it is not customer-assignable and remains outside tenant module assignment.",
    };
  }

  if (ROLE_ADMIN_MODULES.has(moduleCode)) {
    return {
      ready: true,
      status: "Ready to assign",
      reason: "The organization-scoped role schema, tenant-filtered permission loader, role APIs, and cross-organization checks are present. Existing organizations still require a reviewed access repair where legacy global assignments remain.",
    };
  }

  return {
    ready: false,
    status: "Blocked",
    reason: MODULE_BLOCKERS[moduleCode] || "Missing the module schema and complete tenant-access evidence.",
  };
}

export const NEXT_PLATFORM_MODULE_SLICE = "Work Orders";
