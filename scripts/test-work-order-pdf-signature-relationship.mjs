import assert from "node:assert/strict";
import fs from "node:fs";

const helper = fs.readFileSync("lib/hr/employeeSignature.ts", "utf8");
const sync = fs.readFileSync("lib/workOrderPilotDriveSync.server.ts", "utf8");
const pdf = fs.readFileSync("lib/workOrderApprovedPdf.server.ts", "utf8");

assert.match(helper, /from\("hr_employees"\)/);
assert.match(helper, /from\("profiles"\)/);
assert.match(helper, /\.eq\("email", linkedEmail\)/);
assert.doesNotMatch(helper, /hr_employees[\s\S]{0,500}user_id/);
assert.match(helper, /company:companies!hr_employees_company_organization_fkey\(company_name\)/);
assert.match(helper, /site:sites!hr_employees_site_organization_fkey\(site_name\)/);
assert.match(helper, /department:hr_departments!hr_employees_department_organization_fkey\(department_name\)/);
assert.match(helper, /designation:hr_designations!hr_employees_designation_organization_fkey\(designation_name\)/);
assert.doesNotMatch(helper, /company:companies\(company_name\)/);
assert.doesNotMatch(helper, /site:sites\(site_name\)/);
assert.match(sync, /renderApprovedWorkOrderPdfById\(admin, workOrderId, organizationId\)/);
assert.match(pdf, /getEmployeeSignatureBlock\(admin, \{\s*userId,\s*organizationId,\s*includeSignedUrl: false\s*\}\)/);

console.log("Work Order PDF signature relationship contract passed.");
