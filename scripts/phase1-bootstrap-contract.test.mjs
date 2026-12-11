import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../", import.meta.url).pathname;
const sql = fs.readFileSync(`${root}supabase/test-bootstrap/phase1-control-plane-bootstrap.sql`, "utf8");
const seed = fs.readFileSync(`${root}supabase/test-bootstrap/phase1-synthetic-user-seed.sql.template`, "utf8");
const checklist = fs.readFileSync(`${root}supabase/test-bootstrap/phase1-apply-checklist.md`, "utf8");
const tenantContext = fs.readFileSync(`${root}lib/serverTenantContext.ts`, "utf8");

for (const name of ["organizations", "companies", "sites", "profiles", "roles", "user_roles", "user_access_assignments", "erp_module_groups", "erp_modules", "hr_employees", "organization_memberships", "organization_modules", "organization_domains", "organization_branding"]) {
  assert.match(sql, new RegExp(`create table public\\.${name}\\b`), name);
}
assert.match(sql, /revoke all on table public\.%I from public, anon, authenticated/);
assert.match(sql, /grant all on table public\.%I to service_role/);
assert.match(sql, /provision_organization_control_plane/);
assert.match(sql, /security definer/);
assert.match(sql, /r\.role_code = 'platform_owner'/);
assert.match(sql, /organization_domains \(organization_id, hostname, slug/);
assert.match(sql, /grant execute on function public\.provision_organization_control_plane[\s\S]+to service_role/);
assert.doesNotMatch(sql, /rollback;/);
const schemaSection = sql.split("-- Exact provisioning function")[0];
assert.doesNotMatch(schemaSection, /^\s*(insert|copy|update|delete)\b/im, "bootstrap schema section must not contain data statements");
assert.doesNotMatch(sql, /grant\s+all\s+on\s+table\s+public\.[^\n]+\s+to\s+(public|anon|authenticated)/i);
assert.doesNotMatch(sql, /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/);
assert.match(seed, /__PLATFORM_OWNER_USER_UUID__/);
assert.match(seed, /__TENANT_SUPER_ADMIN_AUTH_USER_UUID__/);
assert.match(seed, /'platform_owner', 'active', true/);
assert.match(seed, /'super_admin', 'active', true/);
assert.match(seed, /'hr_employees', 'Employees', '\/hr\/employees', 10, 'active'/);
assert.match(seed, /'reimbursements', 'Reimbursements', '\/hr\/reimbursements', 20, 'active'/);
assert.match(seed, /_module_codes\s*=>\s*'\{\}'::text\[\]/);
assert.doesNotMatch(seed, /password\s*[:=]/i);
assert.match(checklist, /ERP Clone Local/);
assert.match(checklist, /distinct from MRC/);
assert.match(checklist, /to_regclass\('public\.organizations'\)/);
assert.match(tenantContext, /organization_domains.*select\("slug"\)/s);
assert.match(tenantContext, /select\("id,status"\)\.in\("id", organizationIds\)/);
assert.match(tenantContext, /organizationsWithDomainSlug/);
assert.doesNotMatch(tenantContext, /select\("id,slug,status"\)/);
assert.doesNotMatch(fs.readFileSync(`${root}lib/serverAccountAccess.ts`, "utf8"), /from\("hr_employees"\)[\s\S]*eq\("user_id", user\.id\)/);
console.log("Phase 1 bootstrap source contract passed; candidate is review-ready for manual TEST application");
