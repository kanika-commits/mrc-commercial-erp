import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync("supabase/migrations/202612110001_reimbursement_expense_location.sql", "utf8");
const shared = fs.readFileSync("app/api/hr/reimbursements/_shared.ts", "utf8");
const createRoute = fs.readFileSync("app/api/hr/reimbursements/route.ts", "utf8");
const editRoute = fs.readFileSync("app/api/hr/reimbursements/[id]/route.ts", "utf8");
const form = fs.readFileSync("components/hr/ReimbursementForm.tsx", "utf8");

assert.match(migration, /add column if not exists expense_company_id/);
assert.match(migration, /add column if not exists expense_site_id/);
assert.match(migration, /set expense_company_id = company_id/);
assert.match(shared, /ensureExpenseLocationInScope/);
assert.match(shared, /company\.organization_id !== organizationId/);
assert.match(shared, /site\.organization_id !== organizationId/);
assert.match(shared, /!assignment\.company_id \|\| assignment\.company_id === companyId/);
assert.match(shared, /!assignment\.site_id \|\| assignment\.site_id === siteId/);
assert.match(shared, /expense_site_id \|\| claim\.site_id/);
assert.match(shared, /expense_company_id \|\| claim\.company_id/);
assert.match(createRoute, /expense_company_id: expenseCompanyId/);
assert.match(createRoute, /expense_site_id: expenseSiteId/);
assert.match(editRoute, /expense_company_id: expenseCompanyId/);
assert.match(editRoute, /expense_site_id: expenseSiteId/);
assert.match(form, /name="expense_company_id"/);
assert.match(form, /name="expense_site_id"/);

console.log("Clone reimbursement expense-location checks passed.");
