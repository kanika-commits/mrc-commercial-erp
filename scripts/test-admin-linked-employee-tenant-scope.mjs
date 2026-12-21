import fs from "node:fs";

const linking = fs.readFileSync("app/api/admin/users/_employeeLinking.ts", "utf8");
const route = fs.readFileSync("app/api/admin/users/[id]/route.ts", "utf8");
const page = fs.readFileSync("app/admin/users/[id]/page.tsx", "utf8");
const newPage = fs.readFileSync("app/admin/users/new/page.tsx", "utf8");

if (!linking.includes("organization_id: employee.organization_id")) throw new Error("Employee option organization identity is missing.");
if (!linking.includes("Selected employee is outside the explicitly selected organization")) throw new Error("Server selected-organization denial is missing.");
if (!linking.includes("selectedOrganizationIds")) throw new Error("Link validator does not accept the selected organization scope.");
if (/from\("hr_employees"\)[\s\S]{0,180}select\([^)]*\buser_id\b/.test(linking)) throw new Error("Employee linking must not query the removed hr_employees.user_id column.");
if (linking.includes("update({ user_id")) throw new Error("Employee linking must not mutate hr_employees.user_id.");
if (!linking.includes('.eq("email", profile.email)')) throw new Error("Existing email-backed links are not resolved from the employee email.");
if (!route.includes("selectedOrganizationIds: Array.isArray(organization_ids) ? organization_ids : null")) throw new Error("User link endpoint does not pass selected organization scope.");
if (!route.includes("targetOrganizationIds") || !route.includes("loadEmployeeLinkOptions(supabase, actorOrganizationIds, id, targetOrganizationIds)")) throw new Error("User Access lookup must use the target user's assigned organization scope.");
if (!route.includes('from("organization_memberships")') || !route.includes('eq("membership_status", "active")')) throw new Error("User Access lookup must include active membership-only users.");
if (!linking.includes("const organizationIds = (selectedOrganizationIds?.length ? selectedOrganizationIds : actorOrganizationIds) || []")) throw new Error("Employee link helper must resolve an explicit organization scope before querying.");
if (!page.includes("selectedOrganizationIds.includes(employee.organization_id)")) throw new Error("Employee dropdown is not filtered to selected organizations.");
if (!page.includes("setLinkedEmployeeId(\"\")")) throw new Error("Stale linked employee selection is not cleared.");
if (!newPage.includes("employeeOptions.filter((employee: any) => selectedOrganizationIds.includes(employee.organization_id)")) throw new Error("New-user employee dropdown is not filtered to selected organizations.");
if (!newPage.includes("setLinkedEmployeeId(\"\")")) throw new Error("New-user stale linked employee selection is not cleared.");
console.log("PASS: Admin linked-employee options and writes are organization-scoped");
