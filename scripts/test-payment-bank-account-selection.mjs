import assert from "node:assert/strict";
import fs from "node:fs";

const page = fs.readFileSync("app/payments/new/page.tsx", "utf8");
const route = fs.readFileSync("app/api/payments/company-bank-accounts/route.ts", "utf8");
const commercialLookups = fs.readFileSync("app/api/commercial/create-lookups/route.ts", "utf8");

assert.match(page, /company-bank-accounts\?company_id=\$\{encodeURIComponent\(companyId\)\}/,
  "changing company reloads the tenant-authorized account list for that company");
assert.match(page, /String\(account\.status \|\| "active"\)\.toLowerCase\(\) === "active"/,
  "inactive accounts remain excluded from the selectable list");
assert.match(page, /void loadAccountsForCompany\(companyId\)/,
  "the company selector triggers the account reload");
assert.match(page, /const PAYMENT_TYPES = \[[\s\S]*"Invoice"/,
  "the normal Payment form exposes Invoice as a supported payment type");
assert.match(page, /onChange=\{\(e\) => handleInvoiceSelect\(index, e\.target\.value\)\}/,
  "Invoice selection uses the existing linked-invoice handler");
assert.match(page, /disabled=\{!row\.company_id \|\| companyAccounts\.length === 0\}/,
  "a valid active account makes the selector enabled; empty results remain disabled");
assert.match(route, /\.eq\("status", "active"\)/,
  "the server excludes inactive accounts");
assert.match(route, /applyOrganizationScope\(query, organizationScope\)/,
  "the server preserves organization scoping");
assert.match(route, /if \(companyId\).*query = query\.eq\("company_id", companyId\)/s,
  "the server scopes a company-specific lookup to the requested company");
assert.doesNotMatch(commercialLookups, /\.ilike\("itc_status", "claimed"\)/,
  "payment lookups do not incorrectly restrict invoices to ITC-claimed rows");
assert.match(commercialLookups, /\.in\("work_order_id", workOrderIds\)/,
  "invoice lookup remains limited to tenant-scoped Work Order IDs");

console.log("Payment bank-account selection contract checks passed.");
