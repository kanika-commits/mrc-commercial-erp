const PARENT_MODULES: Record<string, string[]> = {
  invoices: ["accounts", "commercial"], itc_claims: ["accounts", "commercial"], payments: ["accounts", "commercial"],
  debit_notes: ["accounts", "commercial"], credit_notes: ["accounts", "commercial"], ra_bills: ["accounts", "commercial"], ra_approval: ["accounts", "commercial"],
  work_orders: ["purchase"], wo_approval: ["purchase"], work_order_forms: ["work_orders", "purchase"], ra_bill_forms: ["ra_bills", "accounts", "commercial"],
  procurement_purchase_queue: ["purchase"], procurement_purchase_orders: ["purchase"], procurement_purchase_order_approval: ["purchase"], purchase_requisitions: ["purchase"], purchase_requisition_approval: ["purchase"],
  procurement_gst_billing_delivery_master: ["procurement_purchase_orders", "purchase"], procurement_site_contact_master: ["procurement_purchase_orders", "purchase"], procurement_letterhead_master: ["procurement_purchase_orders", "purchase"], procurement_po_terms_master: ["procurement_purchase_orders", "purchase"], work_order_item_masters: ["work_orders", "purchase"], procurement_material_approvals: ["procurement_items", "purchase"],
  labour_attendance_policy: ["labour_muster_configuration", "labour"], labour_deployments: ["labour_workers", "labour"], labour_contractors: ["labour_workers", "labour"], labour_attendance_approval: ["labour_attendance", "labour"], labour_attendance_import: ["labour_attendance", "labour"], labour_wages: ["labour_workspace", "labour"], labour_advances: ["labour_wages", "labour"],
  hr_employee_import: ["hr_employees", "hr"], hr_employee_document_import: ["hr_employees", "hr"],
};
export function entitlementCandidates(moduleCode: string) { return [moduleCode, ...(PARENT_MODULES[moduleCode] || [])]; }
export function hasModuleEntitlement(enabledModules: string[], moduleCode: string) { return entitlementCandidates(moduleCode).some((candidate) => enabledModules.includes(candidate)); }
