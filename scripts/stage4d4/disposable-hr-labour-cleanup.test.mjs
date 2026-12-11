import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { buildHrLabourCleanupPlan, HR_LABOUR_CLEANUP_ORDER, HR_LABOUR_TEST_TABLES, HR_LABOUR_STORAGE_BUCKETS, validateHrLabourManifest } from "../../lib/disposableHrLabourCleanup.server.ts";

const root = new URL("../..", import.meta.url);
const migration = fs.readFileSync(new URL("supabase/migrations/202612010021_disposable_hr_labour_test_tracking.sql", root), "utf8");
const userMigration = fs.readFileSync(new URL("supabase/migrations/202612010022_disposable_hr_labour_user_tracking.sql", root), "utf8");
const employeeRoute = fs.readFileSync(new URL("app/api/hr/employees/route.ts", root), "utf8");
const userRoute = fs.readFileSync(new URL("app/api/admin/create-user/route.ts", root), "utf8");
const cleanupSource = fs.readFileSync(new URL("lib/disposableHrLabourCleanup.server.ts", root), "utf8");
const multiRunMigration = fs.readFileSync(new URL("supabase/migrations/202612020001_disposable_hr_labour_multi_run_compat.sql", root), "utf8");

describe("disposable HR/Labour cleanup foundation", () => {
  it("is transactional, server-only, and has no insert triggers", () => {
    expect(migration).toMatch(/^begin;/i);
    expect(migration).toMatch(/commit;\s*$/i);
    expect(migration).toContain("revoke all on public.disposable_hr_labour_test_records from public, anon, authenticated");
    expect(migration).toContain("grant all on public.disposable_hr_labour_test_storage_objects to service_role");
    expect(migration).not.toMatch(/create trigger|create or replace function.*track/i);
  });

  it("covers the reviewed HR/Labour table and storage boundary", () => {
    expect(HR_LABOUR_TEST_TABLES).toContain("hr_employees");
    expect(HR_LABOUR_TEST_TABLES).toContain("labour_attendance_submission_version_rows");
    expect(HR_LABOUR_TEST_TABLES).toContain("reimbursement_documents");
    expect(HR_LABOUR_STORAGE_BUCKETS).toEqual(new Set(["employee-documents", "employee-photos", "employee-signatures", "reimbursement-documents", "labour-documents", "Vendor-Documents", "work-order-documents", "procurement-company-letterhead-assets"]));
    expect([...HR_LABOUR_TEST_TABLES]).toEqual(expect.arrayContaining([
      "company_gst_registrations", "company_billing_addresses", "site_delivery_locations", "site_contacts",
      "procurement_address_contacts", "company_po_terms_sections", "company_po_terms_templates",
      "procurement_company_letterhead_versions", "procurement_company_letterheads",
    ]));
    expect(HR_LABOUR_CLEANUP_ORDER).toContain("hr_employee_company_assignments");
  });

  it("plans only exact manifested rows and keys, retaining audit and shells", () => {
    const snapshot = { runId: "run_HR_A_B", organizationIds: ["org-a", "org-b"], authUserIds: ["user-a", "user-b"], auditRetained: true, userRecords: [{ organizationId: "org-a", authUserId: "user-a", resourceType: "profile", rowId: "user-a", createdByRun: true, existedBefore: false }],
      records: [{ runId: "run_HR_A_B", organizationId: "org-a", table: "hr_employees", id: "emp-a", ownership: { strategy: "direct", column: "organization_id" } }],
      storage: [{ runId: "run_HR_A_B", organizationId: "org-a", bucket: "employee-documents", key: "org-a/employees/emp-a/file.pdf" }] };
    const plan = buildHrLabourCleanupPlan(snapshot);
    expect(plan.operations).toEqual(expect.arrayContaining([{ kind: "storage_delete", bucket: "employee-documents", key: "org-a/employees/emp-a/file.pdf" }, { kind: "record_delete", table: "hr_employees", id: "emp-a", organizationId: "org-a", ownership: { strategy: "direct", column: "organization_id" } }]));
    expect(plan.auditRetained).toBe(true);
    expect(plan.organizationShellRetained).toBe(true);
  });

  it("fails closed for untrusted orgs, tables, and storage paths", () => {
    const base = { runId: "run_HR", organizationIds: ["org-a"], authUserIds: [], auditRetained: true, userRecords: [], records: [], storage: [] };
    expect(() => validateHrLabourManifest({ ...base, records: [{ runId: "run_HR", organizationId: "other", table: "hr_employees", id: "x", ownership: { strategy: "direct", column: "organization_id" } }] })).toThrow(/outside/);
    expect(() => validateHrLabourManifest({ ...base, records: [{ runId: "run_HR", organizationId: "org-a", table: "organizations", id: "x", ownership: { strategy: "direct", column: "organization_id" } }] })).toThrow(/unsupported/);
    expect(() => validateHrLabourManifest({ ...base, storage: [{ runId: "run_HR", organizationId: "org-a", bucket: "labour-documents", key: "other/file.pdf" }] })).toThrow(/exact and organization-scoped/);
  });

  it("records a newly created employee in the exact run manifest", () => {
    expect(employeeRoute).toContain('trackHrLabourRecordIfActive');
    expect(employeeRoute).toMatch(/trackHrLabourRecordIfActive\([\s\S]*?"hr_employees"[\s\S]*?data\.id/);
  });

  it("does not claim user/profile ownership that the current manifest cannot prove", () => {
    expect(userRoute).not.toContain('recordHrLabourRecord');
    expect(userRoute).toContain('organization_memberships');
    expect(userRoute).toContain('user_access_assignments');
  });

  it("cleans run-owned business rows when the pre-existing test user has no run manifest", () => {
    expect(cleanupSource).not.toContain('if (!snapshot.userRecords.length) fail("no exact disposable-user manifest exists; refusing cleanup")');
    expect(cleanupSource).toContain("const provenCreatedAuthUserIds");
    expect(cleanupSource).toContain("if (snapshot.userRecords.some((row) => row.organizationId === organizationId");
    expect(cleanupSource).toContain("const trackedEntitlements = await admin.from(\"organization_modules\").delete()");
  });

  it("allows a retained shell to start a new run only after the prior run is cleaned", () => {
    expect(cleanupSource).toContain('organization.data.disposable_test_status !== "cleaned"');
    expect(cleanupSource.indexOf('from("disposable_hr_labour_test_runs").upsert')).toBeLessThan(cleanupSource.indexOf('from("organizations").update({ is_disposable_test'));
  });

  it("uses an organization-only run foreign key while retaining composite child ownership", () => {
    expect(multiRunMigration).toMatch(/^begin;/i);
    expect(multiRunMigration).toMatch(/commit;\s*$/i);
    expect(multiRunMigration).toContain("drop constraint if exists disposable_hr_labour_run_org_fk");
    expect(multiRunMigration).toContain("foreign key (organization_id)");
    expect(multiRunMigration).toContain("references public.organizations(id)");
    expect(multiRunMigration).not.toContain("references public.organizations(id, disposable_test_run_id)");
    expect(multiRunMigration).toContain("pg_get_constraintdef");
  });

  it("requires the new user manifest migration to be transactional and service-role-only", () => {
    expect(userMigration).toMatch(/^begin;/i);
    expect(userMigration).toMatch(/commit;\s*$/i);
    expect(userMigration).toContain("disposable_hr_labour_test_user_records");
    expect(userMigration).toContain("created_by_run");
    expect(userMigration).toContain("existed_before");
    expect(userMigration).toContain("revoke all on public.disposable_hr_labour_test_user_records from public, anon, authenticated");
    expect(userMigration).toContain("grant all on public.disposable_hr_labour_test_user_records to service_role");
  });
});
