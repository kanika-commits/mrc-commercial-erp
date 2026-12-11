import { describe, expect, it } from "vitest";
import fs from "node:fs";

const sql = fs.readFileSync("supabase/migrations/202612010009_disposable_finance_test_tracking.sql", "utf8");
const cleanupCompat = fs.readFileSync("supabase/migrations/202612010010_disposable_finance_cleanup_nullable_documents.sql", "utf8");
const executor = fs.readFileSync("lib/disposableProcurementCleanup.server.ts", "utf8");
const lifecycle = fs.readFileSync("lib/disposableOrganizationTestLifecycle.ts", "utf8");
const assignmentRoute = fs.readFileSync("app/api/admin/organizations/[id]/modules/route.ts", "utf8");
const creditMigration = fs.readFileSync("supabase/migrations/202612020005_disposable_credit_note_exact_run_compat.sql", "utf8");
const failClosedMigration = fs.readFileSync("supabase/migrations/202612040012_disposable_finance_tracking_fail_closed.sql", "utf8");
const recoveryRoute = fs.readFileSync("app/api/admin/disposable-hr-labour-tests/g-run-recovery-dry-run/route.ts", "utf8");
const coordinatedLifecycle = fs.readFileSync("lib/disposableRunLifecycle.server.ts", "utf8");
const cleanupLifecycle = fs.readFileSync("lib/disposableOrganizationTestLifecycle.ts", "utf8");
const creditRoute = fs.readFileSync("app/api/credit-notes/route.ts", "utf8");

describe("disposable Finance cleanup contract", () => {
  it("tracks all Finance/RA parents and children", () => {
    for (const table of ["invoices", "invoice_documents", "payments", "payment_documents", "ra_bills", "ra_bill_documents", "ra_bill_rejections", "debit_notes", "debit_note_documents", "debit_note_rejections"]) {
      expect(sql).toContain(`'${table}'`);
    }
    expect(sql).toContain("track_disposable_finance_test_row");
  });
  it("tracks Credit Note parents and approval audit rows through the supported helper", () => {
    expect(creditRoute).toContain('trackDisposableProcurementRecord(admin(), wo.organization_id, "credit_notes", note.id)');
    expect(creditRoute).toContain('trackDisposableProcurementRecord(admin(), note.organization_id, "credit_note_audit", auditRow.id)');
    expect(creditRoute).toContain('.eq("organization_id", wo.organization_id)');
  });
  it("requires exact disposable organization/run ownership and service role", () => {
    expect(sql).toMatch(/o\.is_disposable_test/);
    expect(sql).toMatch(/o\.disposable_test_run_id = p_run_id/);
    expect(sql).toMatch(/revoke all on function public\.cleanup_disposable_finance_records\(uuid, text\) from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.cleanup_disposable_finance_records\(uuid, text\) to service_role/);
    expect(sql).toContain("audit_retained");
  });
  it("keeps the application cleanup feature-gated and exact-run", () => {
    expect(executor).toContain("DISPOSABLE_PROCUREMENT_TEST_FLAG");
    expect(executor).toContain("p_run_id: runId");
    expect(executor).toContain("cleanup_disposable_procurement_records");
  });
  it("accepts every finance row handled by the cleanup RPC", () => {
    for (const table of ["payment_documents", "invoice_documents", "debit_note_rejections", "debit_note_documents", "ra_bill_rejections", "ra_bill_documents", "payments", "invoices", "debit_notes", "ra_bills"]) {
      expect(lifecycle).toContain(`\"${table}\"`);
      expect(executor).toContain(`\"${table}\"`);
    }
    expect(assignmentRoute).toContain('"ra_bills"');
    expect(assignmentRoute).toContain('"ra_approval"');
    expect(assignmentRoute).toContain('"payments"');
    expect(assignmentRoute).toContain('"debit_notes"');
    for (const table of ["credit_notes", "credit_note_documents", "credit_note_rejections", "credit_note_audit"]) expect(creditMigration).toContain(`'${table}'`);
    expect(assignmentRoute).toContain('"credit_notes"');
  });
  it("keeps nullable legacy document cleanup parent-scoped in the forward repair", () => {
    expect(cleanupCompat).toMatch(/join public\.payments p on p\.id = d\.payment_id/);
    expect(cleanupCompat).toMatch(/join public\.debit_notes n on n\.id = d\.debit_note_id/);
    expect(cleanupCompat).toMatch(/revoke all on function public\.cleanup_disposable_finance_records\(uuid, text\) from public, anon, authenticated/);
  });

  it("fails closed when Finance ownership cannot be resolved or recorded", () => {
    expect(failClosedMigration).toContain("organization ownership could not be resolved");
    expect(failClosedMigration).toContain("exact ownership was not recorded");
    expect(failClosedMigration).toContain("on conflict (run_id, table_name, record_id) do nothing");
    expect(failClosedMigration).toContain("revoke all on function public.track_disposable_finance_test_row() from public, anon, authenticated");
  });

  it("does not redefine the existing G Pair marker while preparing another run", () => {
    expect(failClosedMigration).not.toContain("disposable_test_run_id =");
    expect(failClosedMigration).not.toContain("update public.organizations");
    expect(failClosedMigration).not.toContain("delete from public.disposable_procurement_test_records");
  });

  it("keeps the supported second-run path fail-closed while Pair owns G", () => {
    expect(coordinatedLifecycle).toContain("Organization already has another disposable test run.");
    expect(coordinatedLifecycle).toContain("current.disposable_test_run_id !== args.runId");
    expect(recoveryRoute).toContain("read_only: true");
    expect(recoveryRoute).toContain("run_RUNTIME_PAIR_20261202");
    expect(recoveryRoute).not.toContain(".update(");
  });

  it("proves cleanup planning preserves the G canary and excludes pre-existing/foreign rows", () => {
    expect(cleanupLifecycle).toContain("PRESERVED_G_SUBMITTED_INVOICE");
    expect(cleanupLifecycle).toContain("isPreservedGInvoiceChild");
    expect(cleanupLifecycle).toContain("preExistingExcluded: boolean");
    expect(cleanupLifecycle).toContain("foreignOrganizationExcluded: boolean");
    expect(cleanupLifecycle).toContain("object.organizationId !== run.organizationId || object.runId !== run.runId");
  });
});
