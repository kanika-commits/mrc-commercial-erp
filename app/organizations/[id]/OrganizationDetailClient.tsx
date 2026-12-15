"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import RequirePermission from "@/components/RequirePermission";
import DeleteOrganizationButton from "@/components/DeleteOrganizationButton";
import DeleteCompanyButton from "@/components/DeleteCompanyButton";
import { apiFetch } from "@/components/hr/hrClient";
import { sortCompanies } from "@/lib/companyOrdering";
import { removeCompanyById } from "@/lib/companyList";
import { previewTestControlsEnabled } from "@/lib/previewTestControls.client";
import { workspaceUrl as formatWorkspaceUrl } from "@/lib/workspaceUrl";

function workspaceUrl(hostname: string) {
  const port = typeof window !== "undefined" && window.location.port ? window.location.port : "3000";
  return formatWorkspaceUrl(hostname, port);
}

const G_ATTENDANCE_REPAIR = {
  organizationId: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145",
  runId: "run_RUNTIME_PAIR_20261202",
  periodId: "6a4825e2-cd7b-48ba-9c32-d1f4e0b95dfb",
  submissionId: "227114d2-311d-48b8-9b04-3d7059e6d42a",
  attendanceId: "e13cf412-e088-4a81-8a3f-30818d3c4033",
};

export default function OrganizationDetailClient({ organizationId }: { organizationId: string }) {
  const testControlsEnabled = previewTestControlsEnabled;
  const [data, setData] = useState<any>(null);
  const [moduleData, setModuleData] = useState<any>(null);
  const [moduleBusy, setModuleBusy] = useState<string | null>(null);
  const [moduleMessage, setModuleMessage] = useState("");
  const [disposableRunId, setDisposableRunId] = useState("run_ITEM_MASTER_20261201");
  const [disposableMessage, setDisposableMessage] = useState("");
  const [disposableDryRun, setDisposableDryRun] = useState<any>(null);
  const [disposableBusy, setDisposableBusy] = useState(false);
  const [hrLabourRunId, setHrLabourRunId] = useState("run_HR_LABOUR_20261201");
  const [hrLabourMessage, setHrLabourMessage] = useState("");
  const [hrLabourSetupBusy, setHrLabourSetupBusy] = useState(false);
  const [hrLabourManifest, setHrLabourManifest] = useState<any>(null);
  const [assignmentOptions, setAssignmentOptions] = useState<any>(null);
  const [assignmentUserId, setAssignmentUserId] = useState("");
  const [assignmentSiteId, setAssignmentSiteId] = useState("");
  const [assignmentRunId, setAssignmentRunId] = useState("");
  const [financeCoverage, setFinanceCoverage] = useState<any>(null);
  const [gInvoiceRecoveryDryRun, setGInvoiceRecoveryDryRun] = useState<any>(null);
  const [gRABillRecoveryDryRun, setGRABillRecoveryDryRun] = useState<any>(null);
  const [gUserLifecycleDryRun, setGUserLifecycleDryRun] = useState<any>(null);
  const [gGrnStorageReconcile, setGGrnStorageReconcile] = useState<any>(null);
  const [gRunResume, setGRunResume] = useState<any>(null);
  const [attendanceDryRun, setAttendanceDryRun] = useState<any>(null);
  const [attendanceCleanupDryRun, setAttendanceCleanupDryRun] = useState<any>(null);
  const [companyFormOpen, setCompanyFormOpen] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [companyCode, setCompanyCode] = useState("");
  const [companyBusy, setCompanyBusy] = useState(false);
  const [companyMessage, setCompanyMessage] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    void Promise.all([
      apiFetch(`/api/organizations/${organizationId}/detail`),
      apiFetch(`/api/admin/organizations/${organizationId}/modules`),
    ]).then(([detail, modules]) => {
      const domains = (detail.domains || []).map((domain: any) => ({ ...domain, hostname: workspaceUrl(domain.hostname) }));
      setData({ ...detail, domains });
      setModuleData(modules);
    }).catch((reason: any) => setError(reason?.message || "Could not load the organization."));
  }, [organizationId]);
  async function toggleModule(module: any) {
    setModuleBusy(module.module_code);
    setModuleMessage("");
    try {
      const result = await apiFetch(`/api/admin/organizations/${organizationId}/modules`, {
        method: "PUT",
        body: JSON.stringify({
          module_code: module.module_code,
          enabled: !module.enabled,
          ...(module.testOnlyAssignable ? { runtime_test: true } : {}),
          ...(["ra_bills", "labour_wages"].includes(module.module_code) && !module.enabled ? { action_codes: ["view"] } : {}),
        }),
      });
      // Re-read the authoritative inventory after the write. The PUT response
      // confirms the saved row, while the GET also refreshes readiness and
      // assignment presentation so the button cannot remain stale after an
      // enable/disable round trip.
      const refreshed = await apiFetch(`/api/admin/organizations/${organizationId}/modules`);
      setModuleData(refreshed);
      if (refreshed?.modules?.some((item: any) =>
        item.module_code === module.module_code && item.enabled === (result?.module?.enabled === true))) {
        setModuleMessage("");
      }
    } catch (reason: any) {
      setModuleMessage(reason?.message || "Could not update module availability.");
    } finally {
      setModuleBusy(null);
    }
  }
  async function createCompany() {
    setCompanyBusy(true);
    setCompanyMessage("");
    try {
      await apiFetch("/api/companies", {
        method: "POST",
        body: JSON.stringify({ organization_id: organizationId, company_name: companyName, company_code: companyCode }),
      });
      const refreshed = await apiFetch(`/api/organizations/${organizationId}/detail`);
      setData(refreshed);
      setCompanyName("");
      setCompanyCode("");
      setCompanyFormOpen(false);
      setCompanyMessage("Company added successfully.");
    } catch (reason: any) {
      setCompanyMessage(reason?.message || "Could not add company.");
    } finally {
      setCompanyBusy(false);
    }
  }
  function handleCompanyDeleted(companyId: string) {
    setData((current: any) => current ? {
      ...current,
      companies: removeCompanyById(current.companies || [], companyId),
    } : current);
    setCompanyMessage("Company deleted successfully.");
  }
  async function startDisposableItemMasterTest() {
    // A cleaned run may retain an old membership row after its Auth user is
    // deleted. The newest active membership is the replacement user created
    // for the next run; the server still verifies the Auth record before any
    // marker or entitlement write.
    const authUserId = users?.filter((user: any) => user?.id).at(-1)?.id;
    if (!authUserId) {
      setDisposableMessage("The disposable organization has no dedicated Auth user.");
      return;
    }
    setDisposableBusy(true);
    setDisposableMessage("");
    try {
      const result = await apiFetch("/api/admin/disposable-procurement-tests", {
        method: "POST",
        body: JSON.stringify({ organization_id: organizationId, run_id: disposableRunId, auth_user_id: authUserId }),
      });
      setDisposableMessage(result?.status === "active" ? "Disposable test run is active. Enable procurement_items below." : "Disposable test setup completed.");
    } catch (reason: any) {
      setDisposableMessage(reason?.message || "Disposable test setup failed.");
    } finally {
      setDisposableBusy(false);
    }
  }
  async function cleanupDisposableItemMasterTest() {
    setDisposableBusy(true);
    setDisposableMessage("");
    try {
      const result = await apiFetch(`/api/admin/disposable-procurement-tests/${encodeURIComponent(disposableRunId)}/cleanup`, {
        method: "POST",
        body: JSON.stringify({ organization_id: organizationId, run_id: disposableRunId }),
      });
      setDisposableMessage(result?.organizationShellRetained ? "Cleanup completed; the disposable organization shell was retained." : "Cleanup completed.");
    } catch (reason: any) {
      setDisposableMessage(reason?.message || "Disposable cleanup is incomplete; retry is required.");
    } finally {
      setDisposableBusy(false);
    }
  }
  async function dryRunDisposableItemMasterTest() {
    setDisposableBusy(true); setDisposableMessage(""); setDisposableDryRun(null);
    try {
      const result = await apiFetch(`/api/admin/disposable-procurement-tests/${encodeURIComponent(disposableRunId)}/cleanup`, { method: "POST", body: JSON.stringify({ organization_id: organizationId, run_id: disposableRunId, dry_run: true }) });
      setDisposableDryRun(result);
      setDisposableMessage(result?.dry_run === true ? "Read-only cleanup dry run passed." : "Cleanup dry run did not return a dry-run result.");
    } catch (reason: any) {
      if (reason?.dry_run && reason?.snapshot) setDisposableDryRun(reason);
      setDisposableMessage(reason?.message || "Disposable cleanup dry run failed.");
    }
    finally { setDisposableBusy(false); }
  }
  async function startHrLabourDisposableTest() {
    const authUserId = users?.filter((user: any) => user?.id).at(-1)?.id;
    if (!authUserId) { setHrLabourMessage("The disposable organization has no dedicated Auth user."); return; }
    setDisposableBusy(true); setHrLabourMessage("");
    try {
      await apiFetch("/api/admin/disposable-hr-labour-tests", { method: "POST", body: JSON.stringify({ organization_id: organization.id, run_id: hrLabourRunId, auth_user_id: authUserId }) });
      setHrLabourMessage("HR/Labour disposable run is active. Enable only the ten test modules below.");
      const modules = await apiFetch(`/api/admin/organizations/${organization.id}/modules`); setModuleData(modules);
    } catch (reason: any) { setHrLabourMessage(reason?.message || "Disposable HR/Labour setup failed."); } finally { setDisposableBusy(false); }
  }
  async function prepareHrLabourPrerequisites() {
    setHrLabourSetupBusy(true); setHrLabourMessage("");
    try { await apiFetch("/api/admin/disposable-hr-labour-tests/prerequisites", { method: "POST", body: JSON.stringify({ organization_id: organization.id, run_id: hrLabourRunId }) }); setHrLabourMessage("Fresh HR department and designation prepared and tracked."); }
    catch (reason: any) { setHrLabourMessage(reason?.message || "HR/Labour prerequisite setup failed."); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function inspectHrLabourManifest() {
    setHrLabourSetupBusy(true); setHrLabourMessage("");
    try {
      const result = await apiFetch(`/api/admin/disposable-hr-labour-tests/manifest?organization_id=${encodeURIComponent(organization.id)}`);
      setHrLabourManifest(result);
      setHrLabourMessage("Read-only manifest loaded.");
    } catch (reason: any) { setHrLabourMessage(reason?.message || "Manifest inspection failed."); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function inspectFinanceCoverage() {
    setHrLabourSetupBusy(true); setHrLabourMessage("");
    try {
      const result = await apiFetch("/api/admin/disposable-finance-tests/coverage");
      setFinanceCoverage(result);
      setHrLabourMessage(result?.isolated_clone && result?.cleanup_rpc?.present ? "Clone identity and finance cleanup RPC verified read-only; trigger presence still requires applied migration evidence." : "Finance coverage is not proven for the isolated clone.");
    } catch (reason: any) { setHrLabourMessage(reason?.message || "Finance coverage inspection failed."); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function inspectGInvoiceRecovery() {
    setHrLabourSetupBusy(true);
    setGInvoiceRecoveryDryRun(null);
    try {
      const result = await apiFetch("/api/admin/disposable-g-invoice-recovery", { method: "POST", body: JSON.stringify({ dry_run: true }) });
      setGInvoiceRecoveryDryRun(result);
    } catch (reason: any) {
      setGInvoiceRecoveryDryRun(reason?.body || { error: reason?.message || "G invoice recovery dry run failed." });
    } finally { setHrLabourSetupBusy(false); }
  }
  async function executeGInvoiceRecovery() {
    setHrLabourSetupBusy(true);
    try {
      const result = await apiFetch("/api/admin/disposable-g-invoice-recovery", { method: "POST", body: JSON.stringify({ execute: true, confirmation: "RECOVER_G_INVOICE_RT G-E2E-INV-20261204-001" }) });
      setGInvoiceRecoveryDryRun(result);
    } catch (reason: any) {
      setGInvoiceRecoveryDryRun(reason?.body || { error: reason?.message || "G invoice recovery failed." });
    } finally { setHrLabourSetupBusy(false); }
  }
  async function reconcileGInvoiceRecovery() {
    setHrLabourSetupBusy(true);
    try { setGInvoiceRecoveryDryRun(await apiFetch("/api/admin/disposable-g-invoice-recovery", { method: "POST", body: JSON.stringify({ reconcile: true }) })); }
    catch (error: any) { setGInvoiceRecoveryDryRun({ error: error?.message || "Reconciliation failed." }); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function inspectGRABillRecovery() {
    setHrLabourSetupBusy(true);
    setGRABillRecoveryDryRun({ status: "working", scope: "exact G RA Bill recovery dry run" });
    try { setGRABillRecoveryDryRun(await apiFetch("/api/admin/disposable-g-ra-bill-recovery", { method: "POST", body: JSON.stringify({ dry_run: true }) })); }
    catch (reason: any) { setGRABillRecoveryDryRun(reason?.body || { error: reason?.message || "G RA Bill recovery dry run failed." }); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function executeGRABillRecovery() {
    setHrLabourSetupBusy(true);
    try { setGRABillRecoveryDryRun(await apiFetch("/api/admin/disposable-g-ra-bill-recovery", { method: "POST", body: JSON.stringify({ execute: true, confirmation: "RECOVER_G_RA_BILL_2b2aac5c-e6da-4ef7-ae9e-d69b7b0629a7" }) })); }
    catch (reason: any) { setGRABillRecoveryDryRun(reason?.body || { error: reason?.message || "G RA Bill recovery failed." }); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function inspectGUserLifecycle() {
    setHrLabourSetupBusy(true);
    setGUserLifecycleDryRun({ status: "working", scope: "exact G User lifecycle dry run" });
    try {
      setGUserLifecycleDryRun(await apiFetch("/api/admin/disposable-g-user-lifecycle", { method: "POST", body: JSON.stringify({ dry_run: true }) }));
    } catch (reason: any) {
      setGUserLifecycleDryRun(reason?.body || { error: reason?.message || "G User lifecycle dry run failed." });
    } finally { setHrLabourSetupBusy(false); }
  }
  async function reconcileGUserLifecycle() {
    setHrLabourSetupBusy(true);
    try { setGUserLifecycleDryRun(await apiFetch("/api/admin/disposable-g-user-lifecycle", { method: "POST", body: JSON.stringify({ reconcile: true }) })); }
    catch (reason: any) { setGUserLifecycleDryRun(reason?.body || { error: reason?.message || "G User lifecycle reconciliation failed." }); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function reconcileGGrnStorage() {
    setHrLabourSetupBusy(true);
    try { setGGrnStorageReconcile(await apiFetch("/api/admin/disposable-g-grn-storage-reconcile", { method: "POST", body: JSON.stringify({}) })); }
    catch (reason: any) { setGGrnStorageReconcile(reason?.body || { error: reason?.message || "GRN storage reconciliation failed." }); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function resumeGRun() {
    setGRunResume({ loading: true });
    try { setGRunResume(await apiFetch("/api/admin/disposable-g-run-resume", { method: "POST" })); }
    catch (error: any) { setGRunResume({ error: error?.message || "Resume refused." }); }
  }
  function attendanceDryRunProven(result: any) {
    const ids = new Set((result?.records || []).map((row: any) => `${row.table_name}:${row.record_id}`));
    return result?.proven === true
      && result?.read_only === true
      && result?.organization_id === G_ATTENDANCE_REPAIR.organizationId
      && result?.run_id === G_ATTENDANCE_REPAIR.runId
      && [
        `employee_attendance_periods:${G_ATTENDANCE_REPAIR.periodId}`,
        `employee_attendance_daily_submissions:${G_ATTENDANCE_REPAIR.submissionId}`,
        `employee_attendance:${G_ATTENDANCE_REPAIR.attendanceId}`,
      ].every((key) => ids.has(key));
  }
  async function dryRunVerifiedGEmployeeAttendanceManifest() {
    setHrLabourSetupBusy(true); setHrLabourMessage(""); setAttendanceCleanupDryRun(null);
    try {
      const result = await apiFetch("/api/admin/disposable-hr-labour-tests/repair-employee-attendance-manifest", {
        method: "POST",
        body: JSON.stringify({
          organization_id: G_ATTENDANCE_REPAIR.organizationId,
          period_id: G_ATTENDANCE_REPAIR.periodId,
          submission_id: G_ATTENDANCE_REPAIR.submissionId,
          attendance_id: G_ATTENDANCE_REPAIR.attendanceId,
          dry_run: true,
        }),
      });
      if (!attendanceDryRunProven(result)) throw new Error("The dry run did not prove all three rows belong to G’s active run.");
      setAttendanceDryRun(result);
      setHrLabourMessage("Attendance provenance dry run passed. Repair is now enabled.");
    } catch (reason: any) {
      setAttendanceDryRun(null);
      setHrLabourMessage(reason?.message || "Attendance provenance dry run failed.");
    } finally { setHrLabourSetupBusy(false); }
  }
  async function repairVerifiedGEmployeeAttendanceManifest() {
    if (!attendanceDryRunProven(attendanceDryRun)) {
      setHrLabourMessage("Run the read-only attendance dry run successfully before repairing.");
      return;
    }
    setHrLabourSetupBusy(true); setHrLabourMessage("");
    try {
      const repaired = await apiFetch("/api/admin/disposable-hr-labour-tests/repair-employee-attendance-manifest", {
        method: "POST",
        body: JSON.stringify({
          organization_id: G_ATTENDANCE_REPAIR.organizationId,
          period_id: G_ATTENDANCE_REPAIR.periodId,
          submission_id: G_ATTENDANCE_REPAIR.submissionId,
          attendance_id: G_ATTENDANCE_REPAIR.attendanceId,
          dry_run: false,
        }),
      });
      if (repaired?.proven !== true || repaired?.repaired !== true || repaired?.run_id !== G_ATTENDANCE_REPAIR.runId) throw new Error("Attendance provenance repair was not confirmed.");
      const manifest = await apiFetch(`/api/admin/disposable-hr-labour-tests/manifest?organization_id=${encodeURIComponent(G_ATTENDANCE_REPAIR.organizationId)}`);
      const manifestKeys = new Set((manifest?.records || []).filter((row: any) => row.run_id === G_ATTENDANCE_REPAIR.runId).map((row: any) => `${row.table_name}:${row.record_id}`));
      const expected = [
        `employee_attendance_periods:${G_ATTENDANCE_REPAIR.periodId}`,
        `employee_attendance_daily_submissions:${G_ATTENDANCE_REPAIR.submissionId}`,
        `employee_attendance:${G_ATTENDANCE_REPAIR.attendanceId}`,
      ];
      if (!expected.every((key) => manifestKeys.has(key))) throw new Error("Manifest verification did not find all three repaired attendance rows.");
      const cleanup = await apiFetch(`/api/admin/disposable-hr-labour-tests/${encodeURIComponent(G_ATTENDANCE_REPAIR.runId)}/cleanup`, {
        method: "POST",
        body: JSON.stringify({ run_id: G_ATTENDANCE_REPAIR.runId, organization_ids: [G_ATTENDANCE_REPAIR.organizationId], auth_user_ids: [], dry_run: true }),
      });
      setAttendanceCleanupDryRun(cleanup);
      setAttendanceDryRun(repaired);
      setHrLabourManifest(manifest);
      setHrLabourMessage("Attendance rows repaired and manifest-verified; cleanup was dry-run only.");
    } catch (reason: any) { setHrLabourMessage(reason?.message || "Attendance provenance repair failed."); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function repairVerifiedGWorkOrderManifest() {
    setHrLabourSetupBusy(true); setHrLabourMessage("");
    try {
      const dryRun = await apiFetch("/api/admin/disposable-hr-labour-tests/repair-work-order-manifest", {
        method: "POST",
        body: JSON.stringify({ organization_id: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", run_id: "run_RUNTIME_PAIR_20261202", work_order_id: "22666235-9225-478f-ba30-1b6b1f368b79", dry_run: true }),
      });
      if (!dryRun?.proven) throw new Error("The Work Order provenance could not be proven.");
      const repaired = await apiFetch("/api/admin/disposable-hr-labour-tests/repair-work-order-manifest", {
        method: "POST",
        body: JSON.stringify({ organization_id: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", run_id: "run_RUNTIME_PAIR_20261202", work_order_id: "22666235-9225-478f-ba30-1b6b1f368b79", dry_run: false }),
      });
      setHrLabourMessage(`Work Order tracking repaired idempotently: ${repaired?.plan?.records?.length || 0} rows and ${repaired?.plan?.storage?.length || 0} files.`);
      await inspectHrLabourManifest();
    } catch (reason: any) { setHrLabourMessage(reason?.message || "Work Order manifest repair failed."); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function reconcileGRunTracker() {
    setHrLabourSetupBusy(true); setHrLabourMessage("");
    try {
      const result = await apiFetch("/api/admin/disposable-hr-labour-tests/reconcile-g-run", {
        method: "POST",
        body: JSON.stringify({ organization_id: "d680fe7c-091f-4c3a-aa3f-4a1dd6afa145", run_id: "run_RUNTIME_E2E_G_20261204_1045" }),
      });
      setHrLabourMessage(result?.already_registered ? "The exact G E2E tracker parent was already registered." : "The exact G E2E tracker parent was registered.");
      // The recovery dry-run is the authoritative cross-tracker readback. Avoid
      // chaining the large historical HR manifest request onto reconciliation.
    } catch (reason: any) { setHrLabourMessage(reason?.message || "G run reconciliation failed."); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function inspectGRunRecovery() {
    setHrLabourSetupBusy(true); setHrLabourMessage("");
    try {
      const result = await apiFetch(`/api/admin/disposable-hr-labour-tests/g-run-recovery-dry-run?organization_id=${encodeURIComponent(organization.id)}`);
      setHrLabourManifest(result);
      setHrLabourMessage(result?.transition?.allowed ? "G recovery dry run passed." : "G recovery dry run is blocked; review the reported conflicts.");
    } catch (reason: any) { setHrLabourMessage(reason?.message || "G recovery dry run failed."); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function loadAssignmentOptions() {
    setHrLabourSetupBusy(true); setHrLabourMessage("");
    try {
      const result = await apiFetch(`/api/admin/disposable-hr-labour-tests?organization_id=${encodeURIComponent(organization.id)}`);
      setAssignmentOptions(result);
      setAssignmentRunId(result.runs?.[0]?.run_id || "");
      setAssignmentUserId(result.users?.[0]?.id || "");
      setAssignmentSiteId(result.sites?.[0]?.id || "");
    } catch (reason: any) { setHrLabourMessage(reason?.message || "Could not load scoped assignment options."); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function addDisposableSiteAssignment() {
    if (!assignmentRunId || !assignmentUserId || !assignmentSiteId) { setHrLabourMessage("Select one active run, Runtime G test user, and Runtime G test site before submitting."); return; }
    setHrLabourSetupBusy(true); setHrLabourMessage("");
    try {
      const result = await apiFetch("/api/admin/disposable-hr-labour-tests", { method: "POST", body: JSON.stringify({ action: "add_site_assignment", organization_id: organization.id, run_id: assignmentRunId, auth_user_id: assignmentUserId, site_id: assignmentSiteId }) });
      setHrLabourMessage(result?.created ? "Tracked site assignment added." : "Tracked site assignment already exists.");
      setAssignmentOptions(null);
    } catch (reason: any) { setHrLabourMessage(reason?.message || "Disposable site assignment failed."); }
    finally { setHrLabourSetupBusy(false); }
  }
  async function cleanupHrLabourDisposableTest() {
    setHrLabourSetupBusy(true); setHrLabourMessage("");
    try {
      await apiFetch(`/api/admin/disposable-hr-labour-tests/${encodeURIComponent(hrLabourRunId)}/cleanup`, {
        method: "POST",
        body: JSON.stringify({ run_id: hrLabourRunId, organization_ids: [organization.id], auth_user_ids: [] }),
      });
      setHrLabourMessage("HR/Labour cleanup completed; the disposable organization shell was retained.");
    } catch (reason: any) { setHrLabourMessage(reason?.message || "HR/Labour cleanup is incomplete; retry is required."); }
    finally { setHrLabourSetupBusy(false); }
  }
  if (error) return <div className="rounded-lg border bg-red-50 p-4 text-red-700">{error}</div>;
  if (!data) return <p className="text-sm text-slate-500">Loading organization...</p>;
  const { companies, users } = data;
  // Test-only panels are keyed by disposable organization code/ID. In a
  // production build, mask those selectors so the controls cannot render;
  // server routes enforce the same boundary independently.
  const organization = testControlsEnabled
    ? data.organization
    : { ...data.organization, code: "", id: "__production__" };
  const companiesModuleEnabled = moduleData?.modules?.some(
    (module: any) => module.module_code === "companies" && module.enabled === true,
  ) === true;
  return (
    <div className="space-y-6">
      {/^(SITEQUBE_TEST_RUNTIME_G|SITEQUBE_TEST_RUNTIME_H)_20261201$/.test(String(organization.code || "")) && <div className="rounded border border-amber-300 bg-amber-50 p-3"><button type="button" disabled={hrLabourSetupBusy} onClick={loadAssignmentOptions} className="rounded border border-amber-700 px-3 py-2 text-sm font-semibold text-amber-800 disabled:text-slate-400">{assignmentOptions ? "Reload assignment options" : "Choose tracked site assignment"}</button>{assignmentOptions && <div className="mt-3 space-y-3"><p className="text-sm text-slate-700">Organization: <strong>{organization.name}</strong> ({organization.id})</p><label className="block text-sm font-medium">Active run<select className="mt-1 block w-full rounded border px-2 py-2" value={assignmentRunId} onChange={(event) => setAssignmentRunId(event.target.value)}>{(assignmentOptions.runs || []).map((run: any) => <option key={run.run_id} value={run.run_id}>{run.run_id} · {run.status}</option>)}</select></label><label className="block text-sm font-medium">Runtime G test user<select className="mt-1 block w-full rounded border px-2 py-2" value={assignmentUserId} onChange={(event) => setAssignmentUserId(event.target.value)}>{(assignmentOptions.users || []).map((user: any) => <option key={user.id} value={user.id}>{user.full_name || user.email} · {user.email}</option>)}</select></label><label className="block text-sm font-medium">Runtime G test site<select className="mt-1 block w-full rounded border px-2 py-2" value={assignmentSiteId} onChange={(event) => setAssignmentSiteId(event.target.value)}>{(assignmentOptions.sites || []).map((site: any) => <option key={site.id} value={site.id}>{site.site_name || site.site_code} · {site.site_code}</option>)}</select></label><p className="text-xs text-slate-600">Submission will validate this exact organization, user, site, and active run server-side.</p><button type="button" disabled={hrLabourSetupBusy || !assignmentRunId || !assignmentUserId || !assignmentSiteId} onClick={addDisposableSiteAssignment} className="rounded bg-amber-700 px-3 py-2 text-sm font-semibold text-white disabled:bg-slate-300">{hrLabourSetupBusy ? "Saving..." : "Confirm tracked assignment"}</button></div>}</div>}
      <div className="flex items-start justify-between gap-4"><div><h1 className="text-3xl font-bold">{organization.name}</h1><p className="text-gray-500">Organization code: {organization.code}</p></div><div className="flex flex-wrap gap-2"><RequirePermission moduleCode="organizations" actionCode="delete" fallback={null}><DeleteOrganizationButton organizationId={organization.id} organizationName={organization.name} redirectTo="/organizations" /></RequirePermission><Link href="/organizations" className="rounded-lg border px-4 py-2">Back</Link></div></div>
      <section className="rounded-lg border bg-white p-6"><h2 className="mb-4 text-xl font-semibold">Organization Information</h2><div className="grid gap-4 md:grid-cols-3"><Info label="Name" value={organization.name} /><Info label="Code" value={organization.code} /><Info label="Status" value={organization.status || "active"} /></div></section>
      <section className="rounded-lg border bg-white p-6"><h2 className="mb-2 text-xl font-semibold">Workspace URLs</h2><p className="mb-4 text-sm text-slate-600">Read-only hostname mappings for this organization.</p>{(data.domains || []).length ? <div className="overflow-hidden rounded border"><table className="w-full text-sm"><thead className="bg-gray-100"><tr><th className="p-3 text-left">Hostname</th><th className="p-3 text-left">Status</th><th className="p-3 text-left">Primary</th><th className="p-3 text-left">Verified</th><th className="p-3 text-left">Action</th></tr></thead><tbody>{data.domains.map((domain: any) => <tr key={domain.id} className="border-t"><td className="p-3 font-mono">{domain.hostname}</td><td className="p-3">{domain.status === "active" ? "Active" : "Inactive"}</td><td className="p-3">{domain.is_primary ? "Primary" : "Non-primary"}</td><td className="p-3">{domain.verified_at ? new Date(domain.verified_at).toLocaleString() : "Not verified"}</td><td className="p-3"><button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => void navigator.clipboard?.writeText(domain.hostname)}>Copy</button></td></tr>)}</tbody></table></div> : <p className="rounded border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600">No workspace URLs configured.</p>}</section>
      <section className="rounded-lg border bg-white p-6"><div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-xl font-semibold">Companies</h2>{companiesModuleEnabled && <RequirePermission moduleCode="companies" actionCode="add" fallback={null}><button type="button" onClick={() => { setCompanyFormOpen((open) => !open); setCompanyMessage(""); }} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">{companyFormOpen ? "Cancel" : "Add company"}</button></RequirePermission>}</div>{moduleData && !companiesModuleEnabled && <p className="mb-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">The Companies module is not enabled for this organization. Enable it in the module inventory before adding or deleting companies.</p>}{companyFormOpen && companiesModuleEnabled && <RequirePermission moduleCode="companies" actionCode="add" fallback={null}><div className="mb-4 flex flex-wrap items-end gap-3 rounded border bg-slate-50 p-4"><label className="text-sm font-medium">Company name<input className="mt-1 block rounded border px-3 py-2" value={companyName} onChange={(event) => setCompanyName(event.target.value)} placeholder="MRC Infrastructure Limited" /></label><label className="text-sm font-medium">Company code<input className="mt-1 block rounded border px-3 py-2 uppercase" value={companyCode} onChange={(event) => setCompanyCode(event.target.value.toUpperCase())} placeholder="MRCIL" /></label><button type="button" disabled={companyBusy || !companyName.trim() || !companyCode.trim()} onClick={createCompany} className="rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:bg-slate-300">{companyBusy ? "Adding..." : "Save company"}</button></div></RequirePermission>}{companyMessage && <p className="mb-3 rounded border bg-slate-50 p-2 text-sm text-slate-700" role="status">{companyMessage}</p>}<div className="overflow-hidden rounded border"><table className="w-full text-sm"><thead className="bg-gray-100"><tr><th className="p-3 text-left">Company</th><th className="p-3 text-left">Code</th><th className="p-3 text-left">Status</th><th className="p-3 text-left">Action</th></tr></thead><tbody>{sortCompanies(companies || []).map((company: any) => <tr key={company.id} className="border-t"><td className="p-3">{company.company_name}</td><td className="p-3">{company.company_code || "-"}</td><td className="p-3">{company.status || "active"}</td><td className="p-3">{companiesModuleEnabled && <RequirePermission moduleCode="companies" actionCode="delete" fallback={null}><DeleteCompanyButton companyId={company.id} companyName={company.company_name} onDeleted={() => handleCompanyDeleted(company.id)} /></RequirePermission>}</td></tr>)}{companies?.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-gray-500">No companies found.</td></tr>}</tbody></table></div></section>
      <section className="rounded-lg border bg-white p-6"><h2 className="mb-4 text-xl font-semibold">Users</h2><div className="overflow-hidden rounded border"><table className="w-full text-sm"><thead className="bg-gray-100"><tr><th className="p-3 text-left">Name</th><th className="p-3 text-left">Email</th><th className="p-3 text-left">Roles</th><th className="p-3 text-left">Status</th></tr></thead><tbody>{users?.map((user: any) => <tr key={user.id} className="border-t"><td className="p-3">{user.full_name || "-"}</td><td className="p-3">{user.email || "-"}</td><td className="p-3">{user.roles?.join(", ") || "-"}</td><td className="p-3">{user.status || "active"}</td></tr>)}{users?.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-gray-500">No users assigned.</td></tr>}</tbody></table></div></section>
      {/^SITEQUBE_TEST_[A-Z0-9_-]+$/.test(String(organization.code || "")) && <section className="rounded-lg border border-blue-200 bg-blue-50 p-6"><h2 className="mb-2 text-xl font-semibold">Disposable Procurement test</h2><p className="mb-3 text-sm text-slate-700">Clone-only test controls. The server requires the disposable marker, exact run ID, feature flag, Platform Owner authorization, and tracked-record cleanup guards. Readiness remains unchanged.</p><div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Run ID<input className="mt-1 block rounded border px-3 py-2" value={disposableRunId} onChange={(event) => setDisposableRunId(event.target.value)} /></label><button type="button" disabled={disposableBusy || !disposableRunId} onClick={startDisposableItemMasterTest} className="rounded bg-blue-600 px-3 py-2 text-sm font-semibold text-white disabled:bg-slate-300">{disposableBusy ? "Working..." : "Start disposable test"}</button><button type="button" disabled={disposableBusy || !disposableRunId} onClick={dryRunDisposableItemMasterTest} className="rounded border border-slate-500 px-3 py-2 text-sm font-semibold text-slate-700 disabled:text-slate-400">Read-only cleanup dry run</button><button type="button" disabled={disposableBusy || !disposableRunId} onClick={cleanupDisposableItemMasterTest} className="rounded border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:text-slate-400">Cleanup exact run</button></div>{disposableMessage && <p className="mt-3 rounded border bg-white p-2 text-sm text-slate-700">{disposableMessage}</p>}{disposableDryRun && <pre className="mt-3 max-h-72 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(disposableDryRun, null, 2)}</pre>}</section>}
      {/^SITEQUBE_TEST_RUNTIME_[A-C]_20261201$/.test(String(organization.code || "")) && <section className="rounded-lg border border-amber-200 bg-amber-50 p-6"><h2 className="mb-2 text-xl font-semibold">Disposable HR/Labour runtime test</h2><p className="mb-3 text-sm text-slate-700">Starts exact persistent run ownership for this fresh disposable organization. No ordinary HR/Labour rows are captured.</p><div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Run ID<input className="mt-1 block rounded border px-3 py-2" value={hrLabourRunId} onChange={(event) => setHrLabourRunId(event.target.value)} /></label><button type="button" disabled={disposableBusy || !hrLabourRunId} onClick={startHrLabourDisposableTest} className="rounded bg-amber-600 px-3 py-2 text-sm font-semibold text-white disabled:bg-slate-300">{disposableBusy ? "Working..." : "Start HR/Labour test"}</button><button type="button" disabled={hrLabourSetupBusy || !hrLabourRunId} onClick={prepareHrLabourPrerequisites} className="rounded border border-amber-700 px-3 py-2 text-sm font-semibold text-amber-800 disabled:text-slate-400">{hrLabourSetupBusy ? "Preparing..." : "Prepare HR lookups"}</button><button type="button" disabled={hrLabourSetupBusy} onClick={inspectHrLabourManifest} className="rounded border border-slate-500 px-3 py-2 text-sm font-semibold text-slate-700 disabled:text-slate-400">Inspect manifest (read-only)</button><button type="button" disabled={hrLabourSetupBusy || !hrLabourRunId} onClick={cleanupHrLabourDisposableTest} className="rounded border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:text-slate-400">Cleanup exact run</button></div>{hrLabourMessage && <p className="mt-3 rounded border bg-white p-2 text-sm text-slate-700">{hrLabourMessage}</p>}{hrLabourManifest && <pre className="mt-3 max-h-72 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(hrLabourManifest, null, 2)}</pre>}</section>}
      <section className="rounded-lg border bg-white p-6"><h2 className="mb-2 text-xl font-semibold">ERP module and page inventory</h2><p className="mb-4 text-sm text-slate-600">Top-level ERP modules are shown as modules. Supporting permissions, masters, imports, approvals, and audit capabilities appear under their parent module. Readiness describes whether each item can safely be assigned.</p>{moduleMessage && <p className="mb-3 rounded border border-red-200 bg-red-50 p-2 text-sm text-red-700">{moduleMessage}</p>}{moduleData?.modules?.length ? <div className="space-y-5">{groupModules(moduleData.modules).map(([group, modules]) => <div key={group}><h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">{group}</h3><div className="space-y-3">{modules.map((module: any) => { const isReady = module.status === "Ready to assign"; const testOnly = module.testOnlyAssignable === true; const nonAssignable = module.status === "Platform Owner only" || module.status === "Self-service"; const assignmentSupported = module.assignmentSupported === true; const canAssign = !nonAssignable && assignmentSupported && (isReady || testOnly); const assignmentLabel = nonAssignable ? (module.status === "Self-service" ? "Available to every authenticated user" : "Not organization-assignable") : !assignmentSupported ? "Unavailable: active catalog entry required" : isReady ? (module.enabled ? "Enabled for this organization" : "Not enabled for this organization") : module.status === "Blocked" ? (module.testOnlyAssignment ? "Enabled for clone runtime test" : "Blocked by prerequisites") : "Available to every authenticated user"; return <div key={`${module.module_code}-${module.route || ""}`} className={`flex items-center justify-between gap-4 rounded border p-3 ${module.presentationKind === "feature" ? "ml-6 border-dashed bg-slate-50" : ""}`}><div className="min-w-0"><p className="font-medium">{module.presentationKind === "feature" && <span className="mr-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Feature</span>}{module.module_name} <span className="font-mono text-xs text-slate-400">{module.module_code}</span></p><p className="text-xs text-slate-500">{module.route || "No page route"} · {module.reason}</p>{testOnly && <p className="mt-1 text-xs font-semibold text-blue-700">Clone test organization only; readiness remains {module.status.toLowerCase()}.</p>}</div><div className="flex shrink-0 items-center gap-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${isReady ? "bg-emerald-100 text-emerald-700" : module.status === "Blocked" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{module.status} · {assignmentLabel}</span>{canAssign ? <button type="button" disabled={moduleBusy === module.module_code} onClick={() => toggleModule(module)} className="rounded bg-blue-600 px-3 py-1 text-sm text-white disabled:cursor-not-allowed disabled:bg-slate-300">{moduleBusy === module.module_code ? "Saving..." : module.enabled ? "Disable" : testOnly ? "Enable for test" : "Enable"}</button> : <span className="text-xs font-medium text-slate-500">{nonAssignable || assignmentSupported ? "No organization assignment" : "Unavailable: active catalog entry required"}</span>}</div></div>; })}</div></div>)}</div> : <p className="text-sm text-slate-500">No module inventory is available.</p>}</section>
      {/^SITEQUBE_TEST_RUNTIME_[D-H]_20261201$/.test(String(organization.code || "")) && <section className="rounded-lg border border-amber-200 bg-amber-50 p-6"><h2 className="mb-2 text-xl font-semibold">Disposable HR/Labour runtime test</h2><p className="mb-3 text-sm text-slate-700">Starts exact persistent run ownership for this fresh disposable organization. No ordinary HR/Labour rows are captured.</p><div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Run ID<input className="mt-1 block rounded border px-3 py-2" value={hrLabourRunId} onChange={(event) => setHrLabourRunId(event.target.value)} /></label><button type="button" disabled={disposableBusy || !hrLabourRunId} onClick={startHrLabourDisposableTest} className="rounded bg-amber-600 px-3 py-2 text-sm font-semibold text-white disabled:bg-slate-300">{disposableBusy ? "Working..." : "Start HR/Labour test"}</button><button type="button" disabled={hrLabourSetupBusy || !hrLabourRunId} onClick={prepareHrLabourPrerequisites} className="rounded border border-amber-700 px-3 py-2 text-sm font-semibold text-amber-800 disabled:text-slate-400">{hrLabourSetupBusy ? "Preparing..." : "Prepare HR lookups"}</button><button type="button" disabled={hrLabourSetupBusy} onClick={inspectHrLabourManifest} className="rounded border border-slate-500 px-3 py-2 text-sm font-semibold text-slate-700 disabled:text-slate-400">Inspect manifest (read-only)</button><button type="button" disabled={hrLabourSetupBusy || !hrLabourRunId} onClick={cleanupHrLabourDisposableTest} className="rounded border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:text-slate-400">Cleanup exact run</button></div>{hrLabourMessage && <p className="mt-3 rounded border bg-white p-2 text-sm text-slate-700">{hrLabourMessage}</p>}{hrLabourManifest && <pre className="mt-3 max-h-72 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(hrLabourManifest, null, 2)}</pre>}</section>}
      {organization.code === "SITEQUBE_TEST_RUNTIME_G_20261201" && <section className="mt-6 rounded-lg border border-blue-200 bg-blue-50 p-6"><h2 className="mb-2 text-xl font-semibold">Verified G Work Order tracking</h2><p className="mb-3 text-sm text-slate-700">Repairs only the proven active G Work Order run; the first request is a dry-run and the second is idempotent.</p><button type="button" disabled={hrLabourSetupBusy} onClick={repairVerifiedGWorkOrderManifest} className="rounded border border-blue-700 px-3 py-2 text-sm font-semibold text-blue-800 disabled:text-slate-400">Repair verified G Work Order tracking</button></section>}
      {organization.code === "SITEQUBE_TEST_RUNTIME_G_20261201" && <section className="mt-6 rounded-lg border border-violet-200 bg-violet-50 p-6"><h2 className="mb-2 text-xl font-semibold">Reconcile G E2E tracker</h2><p className="mb-3 text-sm text-slate-700">Clone-only, idempotent repair for the exact active G run; no business records are created.</p><button type="button" disabled={hrLabourSetupBusy} onClick={reconcileGRunTracker} className="rounded border border-violet-700 px-3 py-2 text-sm font-semibold text-violet-800 disabled:text-slate-400">Reconcile exact G run</button></section>}
      {organization.code === "SITEQUBE_TEST_RUNTIME_G_20261201" && <section className="mt-6 rounded-lg border border-slate-300 bg-slate-50 p-6"><h2 className="mb-2 text-xl font-semibold">G run recovery dry run</h2><p className="mb-3 text-sm text-slate-700">Read-only comparison of the candidate G runs across HR/Labour and Procurement trackers.</p><button type="button" disabled={hrLabourSetupBusy} onClick={inspectGRunRecovery} className="rounded border border-slate-700 px-3 py-2 text-sm font-semibold text-slate-800 disabled:text-slate-400">Inspect G recovery dry run</button></section>}
      {organization.code === "SITEQUBE_TEST_RUNTIME_G_20261201" && <section className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-6"><h2 className="mb-2 text-xl font-semibold">Reconcile G GRN storage tracking</h2><p className="mb-3 text-sm text-slate-700">Platform Owner-only exact G run in cleaning state; inserts only the finalized synthetic GRN storage manifest rows.</p><button type="button" disabled={hrLabourSetupBusy} onClick={reconcileGGrnStorage} className="rounded border border-amber-700 px-3 py-2 text-sm font-semibold text-amber-800 disabled:text-slate-400">Reconcile GRN storage</button>{gGrnStorageReconcile && <pre className="mt-3 max-h-56 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(gGrnStorageReconcile, null, 2)}</pre>}</section>}
      {organization.code === "SITEQUBE_TEST_RUNTIME_G_20261201" && <section className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-6"><h2 className="mb-2 text-xl font-semibold">Resume exact G run</h2><p className="mb-3 text-sm text-slate-700">Platform Owner-only. Rechecks the cleanup planner and changes only the exact G marker from cleaning to active.</p><button type="button" disabled={hrLabourSetupBusy} onClick={resumeGRun} className="rounded border border-emerald-700 px-3 py-2 text-sm font-semibold text-emerald-800 disabled:text-slate-400">Resume G run</button>{gRunResume && <pre className="mt-3 max-h-56 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(gRunResume, null, 2)}</pre>}</section>}
      {organization.code === "SITEQUBE_TEST_RUNTIME_G_20261201" && <section className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 p-6"><h2 className="mb-2 text-xl font-semibold">Finance coverage (read-only)</h2><p className="mb-3 text-sm text-slate-700">Checks clone identity, finance tables, storage buckets, and the cleanup RPC guard without enabling assignments or creating data.</p><button type="button" disabled={hrLabourSetupBusy} onClick={inspectFinanceCoverage} className="rounded border border-emerald-700 px-3 py-2 text-sm font-semibold text-emerald-800 disabled:text-slate-400">Inspect finance coverage</button>{financeCoverage && <pre className="mt-3 max-h-72 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(financeCoverage, null, 2)}</pre>}</section>}
      {organization.id === G_ATTENDANCE_REPAIR.organizationId && <section className="mt-6 rounded-lg border border-violet-200 bg-violet-50 p-6"><h2 className="mb-2 text-xl font-semibold">G employee attendance provenance</h2><p className="mb-3 text-sm text-slate-700">Fixed-scope Platform Owner controls for the three existing G attendance rows. No IDs or run IDs are user-editable. Repair is available only after the exact ownership dry run passes.</p><div className="flex flex-wrap gap-3"><button type="button" disabled={hrLabourSetupBusy} onClick={dryRunVerifiedGEmployeeAttendanceManifest} className="rounded border border-violet-700 px-3 py-2 text-sm font-semibold text-violet-800 disabled:text-slate-400">Dry-run attendance provenance</button><button type="button" disabled={hrLabourSetupBusy || !attendanceDryRunProven(attendanceDryRun)} onClick={repairVerifiedGEmployeeAttendanceManifest} className="rounded bg-violet-700 px-3 py-2 text-sm font-semibold text-white disabled:bg-slate-300">Repair verified attendance manifest</button></div>{attendanceDryRun && <pre className="mt-3 max-h-56 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(attendanceDryRun, null, 2)}</pre>}{attendanceCleanupDryRun && <><p className="mt-3 text-sm font-semibold text-violet-900">Cleanup dry run completed; cleanup was not executed.</p><pre className="mt-2 max-h-56 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(attendanceCleanupDryRun, null, 2)}</pre></>}</section>}
      {organization.code === "SITEQUBE_TEST_RUNTIME_G_20261201" && <section className="mt-6 rounded-lg border border-orange-200 bg-orange-50 p-6"><h2 className="mb-2 text-xl font-semibold">Invoice recovery</h2><p className="mb-3 text-sm text-slate-700">Platform Owner-only fixed-scope recovery for the reviewed synthetic G invoice. The plan is checked again server-side before execution.</p><div className="flex gap-3"><button type="button" disabled={hrLabourSetupBusy} onClick={inspectGInvoiceRecovery} className="rounded border border-orange-700 px-3 py-2 text-sm font-semibold text-orange-800 disabled:text-slate-400">Invoice recovery dry run</button><button type="button" disabled={hrLabourSetupBusy} onClick={executeGInvoiceRecovery} className="rounded bg-orange-700 px-3 py-2 text-sm font-semibold text-white disabled:bg-slate-300">Execute approved recovery</button><button type="button" disabled={hrLabourSetupBusy} onClick={reconcileGInvoiceRecovery} className="rounded border border-red-700 px-3 py-2 text-sm font-semibold text-red-800 disabled:text-slate-400">Reconcile completed recovery</button></div>{gInvoiceRecoveryDryRun && <pre className="mt-3 max-h-72 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(gInvoiceRecoveryDryRun, null, 2)}</pre>}</section>}
      {organization.code === "SITEQUBE_TEST_RUNTIME_G_20261201" && <section className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-6"><h2 className="mb-2 text-xl font-semibold">RA Bill recovery dry run</h2><p className="mb-3 text-sm text-slate-700">Platform Owner-only, clone-only fixed-scope recovery for the approved exact G Draft RA Bill.</p><div className="flex gap-3"><button type="button" disabled={hrLabourSetupBusy} onClick={inspectGRABillRecovery} className="rounded border border-amber-700 px-3 py-2 text-sm font-semibold text-amber-800 disabled:text-slate-400">Dry run</button><button type="button" disabled={hrLabourSetupBusy} onClick={executeGRABillRecovery} className="rounded bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:bg-slate-300">Execute approved recovery</button></div>{gRABillRecoveryDryRun && <pre className="mt-3 max-h-72 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(gRABillRecoveryDryRun, null, 2)}</pre>}</section>}
      {organization.code === "SITEQUBE_TEST_RUNTIME_G_20261201" && <section className="mt-6 rounded-lg border border-cyan-200 bg-cyan-50 p-6"><h2 className="mb-2 text-xl font-semibold">G User lifecycle dry run</h2><p className="mb-3 text-sm text-slate-700">Platform Owner-only exact-run verification for the approved synthetic G user.</p><div className="flex gap-3"><button type="button" disabled={hrLabourSetupBusy} onClick={inspectGUserLifecycle} className="rounded border border-cyan-700 px-3 py-2 text-sm font-semibold text-cyan-800 disabled:text-slate-400">Run dry run</button><button type="button" disabled={hrLabourSetupBusy} onClick={reconcileGUserLifecycle} className="rounded bg-cyan-700 px-3 py-2 text-sm font-semibold text-white disabled:bg-slate-300">Reconcile exact synthetic user</button></div>{gUserLifecycleDryRun && <pre className="mt-3 max-h-72 overflow-auto rounded border bg-white p-3 text-xs">{JSON.stringify(gUserLifecycleDryRun, null, 2)}</pre>}</section>}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs font-medium uppercase text-gray-500">{label}</p><p className="mt-1 font-medium text-gray-900">{value}</p></div>;
}

function groupModules(modules: any[]) {
  const groups = new Map<string, any[]>();
  for (const module of modules) {
    const group = String(module.module_group || "Other");
    groups.set(group, [...(groups.get(group) || []), module]);
  }
  return Array.from(groups.entries()).map(([group, items]) => [
    group,
    [...items].sort((left, right) => {
      if ((left.presentationKind === "feature") !== (right.presentationKind === "feature")) {
        return left.presentationKind === "feature" ? 1 : -1;
      }
      return Number(left.sort_order || 0) - Number(right.sort_order || 0);
    }),
  ] as [string, any[]]);
}
