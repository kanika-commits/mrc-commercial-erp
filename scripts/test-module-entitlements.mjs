import assert from "node:assert/strict";
import { entitlementCandidates, hasModuleEntitlement } from "../lib/moduleEntitlements.ts";

const enabled = ["administration", "accounts", "purchase", "store", "hr", "labour", "reports"];
const valid = {
  companies: "administration", sites: "administration", vendors: "administration",
  company_bank_accounts: "administration", users: "administration", roles: "administration",
  permissions: "administration", organization_drive: "administration", invoices: "accounts",
  payments: "accounts", itc_claims: "accounts", procurement_purchase_queue: "purchase",
  purchase_requisition_approval_configuration: "purchase", work_order_forms: "purchase",
  procurement_goods_receipts: "store", procurement_inventory: "store", procurement_items: "store",
  hr_employees: "hr", hr_attendance: "hr", labour_workers: "labour", labour_workspace: "labour",
};

for (const [moduleCode, parent] of Object.entries(valid)) {
  assert.equal(hasModuleEntitlement(enabled, moduleCode), true, `${moduleCode} should resolve through ${parent}`);
  assert.equal(entitlementCandidates(moduleCode).includes(parent), true, `${moduleCode} missing ${parent} candidate`);
}
assert.equal(hasModuleEntitlement(["accounts"], "vendors"), false, "cross-module entitlement must remain denied");
assert.equal(hasModuleEntitlement(["purchase"], "company_bank_accounts"), false, "cross-tenant parent mismatch must remain denied");
console.log(`validated ${Object.keys(valid).length} parent mappings with legacy compatibility disabled`);
