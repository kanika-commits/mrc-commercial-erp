"use client";

import Link from "next/link";
import { FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { recordClientAuditEvent } from "@/lib/clientAudit";
import { can, hasGlobalAccess } from "@/lib/accessControl";
import { useAccessContext } from "@/components/AccessContext";
import { formatLabourCode, LABOUR_DOCUMENT_TYPES, labelFromCode, normalizeIdentifier } from "@/lib/labour/constants";

const tabs = ["Overview", "Documents", "Transfer History", "Activity"] as const;

const emptyDeploymentForm = {
  contractor_profile_id: "",
  company_id: "",
  site_id: "",
  work_order_id: "",
  manpower_work_order_id: "",
  commercial_model: "contract_basis",
  labour_trade_id: "",
  skill_level: "",
  wage_type: "",
  wage_rate: "",
  effective_from: "",
  deployment_reason: "",
};

const emptyRateForm = {
  base_rate: "",
  effective_from: "",
  reason: "",
};


function formatDateTime(value: string | null | undefined) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value)).replace(", ", "-").replaceAll(" ", "-");
}

function formatDate(value?: string | null) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T00:00:00`)).replaceAll(" ", "-");
}

function paymentModelLabel(value?: string | null) {
  return value === "daily_wage" ? "Daily Wage" : value === "contract_basis" ? "Contractual Labour" : labelFromCode(value);
}

function workOrderLabel(workOrder: any) {
  if (!workOrder?.wo_number) return "Not Assigned";
  return `${workOrder.wo_number}${workOrder.wo_type ? ` — ${workOrder.wo_type}` : ""}`;
}

function assignmentLabel(deployment: any) {
  return workOrderLabel(deployment?.work_orders);
}

function formatCurrency(value: unknown) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return "Not Set";
  return `₹${amount.toLocaleString("en-IN")}`;
}

function rateEffectiveLabel(deployment: any) {
  if (deployment?.daily_rate_effective_from) return formatDate(deployment.daily_rate_effective_from);
  return deployment?.daily_rate_effective_label || "Not Set";
}

function fullAadhaar(value: string | null | undefined) {
  const normalized = normalizeIdentifier(value);
  return normalized || "-";
}

function changedFieldCount(log: any) {
  const oldValues = log.old_values || {};
  const newValues = log.new_values || {};
  const keys = Array.from(new Set([...Object.keys(oldValues), ...Object.keys(newValues)]));
  const changed = keys.filter((key) => JSON.stringify(oldValues[key]) !== JSON.stringify(newValues[key]));
  return changed.length || (log.description ? 1 : 0);
}

export default function LabourWorkerDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const activationSource = searchParams.get("source");
  const { access } = useAccessContext();
  const permissions = access?.permissions || [];
  const global = hasGlobalAccess(access);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>("Overview");
  const [activityLimit, setActivityLimit] = useState(10);
  const [expandedActivity, setExpandedActivity] = useState<Record<string, boolean>>({});
  const [uploading, setUploading] = useState(false);
  const [documentType, setDocumentType] = useState("Aadhaar Card");
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [photoUrl, setPhotoUrl] = useState("");
  const [lookups, setLookups] = useState<any>({ companies: [], sites: [], work_orders: [], contractors: [], trades: [] });
  const [deploymentForm, setDeploymentForm] = useState(emptyDeploymentForm);
  const [manageStatus, setManageStatus] = useState("active");
  const [rateForm, setRateForm] = useState(emptyRateForm);
  const [showDeploymentForm, setShowDeploymentForm] = useState(false);
  const [deploymentError, setDeploymentError] = useState("");
  const [commercialWorkOrders, setCommercialWorkOrders] = useState<any[]>([]);
  const [commercialWorkOrdersLoading, setCommercialWorkOrdersLoading] = useState(false);
  const [commercialWorkOrdersError, setCommercialWorkOrdersError] = useState("");
  const [showDateCorrection, setShowDateCorrection] = useState(false);
  const [dateCorrection, setDateCorrection] = useState({ effective_from: "", reason: "" });
  const [dateCorrectionError, setDateCorrectionError] = useState("");
  const canEdit = global || can(permissions, "labour_workers", "edit");
  const canChangeDeployment = global || can(permissions, "labour_workers", "change_deployment");
  const canChangeRate = global || can(permissions, "labour_workers", "change_rate");
  const canDeploy = canChangeDeployment || canChangeRate;
  // Reactivation is a Labour deployment operation.  Platform Owners still
  // receive `canChangeDeployment` through global access, while scoped users
  // must hold the explicit permission resolved for the selected tenant.
  const canReactivate = canChangeDeployment;
  const canUpload = global || can(permissions, "labour_workers", "upload");
  const canDeleteDocs = global || can(permissions, "labour_documents", "delete");
  const canDelete = global || can(permissions, "labour_workers", "delete");
  const canCorrectDeploymentDate = Boolean(access?.roleCodes.includes("platform_owner") || access?.roleCodes.includes("super_admin"));

  async function token() {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token || "";
  }

  async function parsePayload(response: Response): Promise<any> {
    const text = await response.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return { error: text };
    }
  }

  async function load() {
    const accessToken = await token();
    const [response, lookupResponse] = await Promise.all([
      fetch(`/api/labour/workers/${params.id}`, { headers: { Authorization: `Bearer ${accessToken}` } }),
      fetch("/api/labour/lookups?purpose=labour_deployment", { headers: { Authorization: `Bearer ${accessToken}` } }),
    ]);
    const payload = await parsePayload(response);
    if (response.ok) {
      setData(payload);
      const photo = (payload.documents || []).find((doc: any) => doc.document_type === "Photo" && doc.is_active);
      if (photo) {
        const photoResponse = await fetch(`/api/labour/workers/${params.id}/documents?document_id=${photo.id}`, { headers: { Authorization: `Bearer ${accessToken}` } });
        const photoPayload = await parsePayload(photoResponse);
        setPhotoUrl(photoResponse.ok && photoPayload.url ? photoPayload.url : "");
      } else {
        setPhotoUrl("");
      }
    } else {
      setError(payload.error || "Failed to load labourer.");
    }
    if (lookupResponse.ok) setLookups(await lookupResponse.json());
  }

  useEffect(() => { load(); }, [params.id]);

  async function loadCommercialWorkOrders(form = deploymentForm) {
    const contractorProfileId = form.contractor_profile_id || worker?.current_contractor_profile_id || "";
    if (form.commercial_model !== "contract_basis" && form.commercial_model !== "daily_wage") return;
    if (!contractorProfileId || !form.company_id || !form.site_id) {
      setCommercialWorkOrders([]);
      setCommercialWorkOrdersError("");
      return;
    }
    setCommercialWorkOrdersLoading(true);
    setCommercialWorkOrdersError("");
    const lookupParams = new URLSearchParams({
      purpose: "labour_deployment",
      contractor_profile_id: contractorProfileId,
      company_id: form.company_id,
      site_id: form.site_id,
    });
    if (form.effective_from) lookupParams.set("effective_from", form.effective_from);
    const response = await fetch(`/api/labour/lookups?${lookupParams.toString()}`, { headers: { Authorization: `Bearer ${await token()}` } });
    const payload = await parsePayload(response);
    setCommercialWorkOrdersLoading(false);
    if (!response.ok) {
      setCommercialWorkOrders([]);
      setCommercialWorkOrdersError(payload.error || "Could not load Commercial Work Orders.");
      return;
    }
    setCommercialWorkOrders(payload.work_orders || []);
  }

  useEffect(() => {
    if (!showDeploymentForm) return;
    if (deploymentForm.commercial_model !== "contract_basis" && deploymentForm.commercial_model !== "daily_wage") return;
    loadCommercialWorkOrders();
  }, [showDeploymentForm, deploymentForm.commercial_model, deploymentForm.contractor_profile_id, deploymentForm.company_id, deploymentForm.site_id, deploymentForm.effective_from]);

  async function openDoc(documentId: string) {
    recordClientAuditEvent({ eventType: "view_document", entityType: "labour_worker", recordId: params.id, documentId, source: "labour_worker_detail" });
    setError("");
    const response = await fetch(`/api/labour/workers/${params.id}/documents?document_id=${documentId}`, { headers: { Authorization: `Bearer ${await token()}` } });
    const payload = await parsePayload(response);
    if (!response.ok) return setError(payload.error || "Could not open document.");
    if (payload.url) window.open(payload.url, "_blank");
  }

  async function uploadDoc() {
    if (!documentType) return setError("Select a document type.");
    if (!file) return setError("Choose a document file before uploading.");
    setError("");
    setSuccess("");
    setUploading(true);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("document_type", documentType);
      const response = await fetch(`/api/labour/workers/${params.id}/documents`, { method: "POST", headers: { Authorization: `Bearer ${await token()}` }, body: form });
      const payload = await parsePayload(response);
      if (!response.ok) return setError(payload.error || "Upload failed.");
      setFile(null);
      setFileInputKey((key) => key + 1);
      setSuccess(documentType === "Photo" ? "Profile photo uploaded successfully." : "Document uploaded successfully.");
      await load();
    } catch (uploadError: any) {
      setError(uploadError?.message || "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function deleteDoc(documentId: string) {
    if (!window.confirm("Delete this document?")) return;
    setError("");
    setSuccess("");
    const response = await fetch(`/api/labour/workers/${params.id}/documents?document_id=${documentId}`, { method: "DELETE", headers: { Authorization: `Bearer ${await token()}` } });
    const payload = await parsePayload(response);
    if (!response.ok) return setError(payload.error || "Could not delete document.");
    setSuccess("Document deleted successfully.");
    await load();
  }

  async function deleteWorker(currentWorker: any) {
    if (!window.confirm(`Delete labourer ${currentWorker.worker_name}?`)) return;
    setError("");
    setSuccess("");
    const response = await fetch(`/api/labour/workers/${params.id}`, { method: "DELETE", headers: { Authorization: `Bearer ${await token()}` } });
    const payload = await parsePayload(response);
    if (!response.ok) return setError(payload.error || "Could not delete labourer.");
    setSuccess("Labourer deleted successfully.");
    router.push("/labour/workers");
  }

  async function deactivateWorker(reason = deploymentForm.deployment_reason, effectiveDate = deploymentForm.effective_from || undefined) {
    if (!reason || reason.trim().length < 10) return setDeploymentError("Deactivation reason must be at least 10 characters.");
    const response = await fetch(`/api/labour/workers/${params.id}`, { method: "PUT", headers: { "content-type": "application/json", Authorization: `Bearer ${await token()}` }, body: JSON.stringify({ status: "inactive", status_only: true, reason, effective_date: effectiveDate }) });
    const payload = await parsePayload(response);
    if (!response.ok) return setError(payload.error || "Could not deactivate labourer.");
    setSuccess("Labourer deactivated successfully.");
    await load();
  }

  async function saveDeployment(rateChange: { base_rate: string; effective_from: string; reason: string } | null = null) {
    setDeploymentError("");
    setSuccess("");
    if (currentDeployment && deploymentForm.effective_from && deploymentForm.effective_from <= currentDeployment.effective_from) {
      return setDeploymentError(`Transfer date must be after ${formatDate(currentDeployment.effective_from)}.`);
    }
    if (currentDeployment && deploymentForm.deployment_reason.trim().length < 10) {
      return setDeploymentError("Enter a transfer reason of at least 10 characters.");
    }
    if (worker.status === "inactive" && !deploymentForm.deployment_reason.trim()) {
      return setDeploymentError("Reactivation Reason is required.");
    }
    if (deploymentForm.commercial_model === "daily_wage") {
      if (!/^\d+(\.\d+)?$/.test(deploymentForm.wage_rate) || Number(deploymentForm.wage_rate) <= 0) {
        return setDeploymentError("Daily Rate must be a positive number.");
      }
      if (validDailyWorkOrders.length === 0) {
        return setDeploymentError(`No approved Daily Wage Work Order is available for ${contractorName || "the selected contractor"} on ${formatDate(deploymentForm.effective_from)}.`);
      }
      if (!deploymentForm.work_order_id) {
        return setDeploymentError("Select an approved Daily Wage Work Order before creating the deployment.");
      }
    }
    if (deploymentForm.commercial_model === "contract_basis" && !deploymentForm.manpower_work_order_id) {
      return setDeploymentError("Select an approved Manpower Work Order before creating the deployment.");
    }
    const response = await fetch(`/api/labour/workers/${params.id}/deployments`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${await token()}` },
      body: JSON.stringify({
        ...deploymentForm,
        ...(rateChange ? { rate_change: rateChange } : {}),
        ...(currentDeployment && deploymentForm.effective_from === currentDeployment.effective_from ? { correction_mode: true } : {}),
      }),
    });
    const payload = await parsePayload(response);
    if (!response.ok) return setDeploymentError(payload.error || "Failed to save deployment.");
    setDeploymentForm(emptyDeploymentForm);
    setShowDeploymentForm(false);
    setDeploymentError("");
    setCommercialWorkOrders([]);
    setCommercialWorkOrdersError("");
    setSuccess(currentDeployment ? "Worker transferred successfully." : "Initial deployment created.");
    await load();
    if (worker.status === "inactive" && activationSource === "registration") router.push("/labour/workers/new");
  }

  async function saveRateChange(form = rateForm, rateCorrection = false) {
    setDeploymentError("");
    setSuccess("");
    if (!canChangeRate) return setDeploymentError("You do not have permission to change the wage rate.");
    if (!form.effective_from) return setDeploymentError("Effective From is required.");
    if (currentDeployment && form.effective_from <= currentDeployment.effective_from && !rateCorrection) {
      return setDeploymentError(`Effective From must be after the current deployment start date (${formatDate(currentDeployment.effective_from)}). Use Correct Deployment Date for an authorized historical correction.`);
    }
    if (!/^\d+$/.test(form.base_rate) || Number(form.base_rate) <= 0) return setDeploymentError("New Daily Rate must be a positive whole rupee amount.");
    const reason = form.reason.trim();
    if (!reason) return setDeploymentError("Reason is required.");
    if (reason.length < 10) return setDeploymentError("Reason must be at least 10 characters.");
    const response = await fetch(`/api/labour/workers/${params.id}/wage-rates`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${await token()}` },
      body: JSON.stringify({
        wage_type: "daily",
        base_rate: form.base_rate,
        effective_from: form.effective_from,
        reason,
        deployment_id: currentDeployment?.id || null,
        trade_id: currentDeployment?.labour_trade_id || worker.labour_trade_id || null,
        work_order_id: currentDeployment?.work_order_id || worker.current_work_order_id || null,
        ...(rateCorrection ? { rate_correction: true } : {}),
      }),
    });
    const payload = await parsePayload(response);
    if (!response.ok) return setDeploymentError(payload.error || "Failed to update daily rate.");
    setRateForm(emptyRateForm);
    setShowDeploymentForm(false);
    setDeploymentError("");
    setSuccess("Daily rate updated successfully.");
    await load();
  }

  async function saveManageWork() {
    const assignmentChanged = currentDeployment && [
      [deploymentForm.contractor_profile_id, currentDeployment.contractor_profile_id],
      [deploymentForm.company_id, currentDeployment.company_id],
      [deploymentForm.site_id, currentDeployment.site_id],
      [deploymentForm.work_order_id, currentDeployment.work_order_id || ""],
      [deploymentForm.labour_trade_id, currentDeployment.labour_trade_id || ""],
      [deploymentForm.commercial_model, currentDeployment.commercial_model],
    ].some(([next, current]) => String(next || "") !== String(current || ""));
    const currentRate = Number(currentDeployment?.wage_rate ?? currentDeployment?.daily_rate ?? 0);
    const nextRate = Number(deploymentForm.wage_rate || 0);
    const rateChanged = deploymentForm.wage_rate !== "" && nextRate !== currentRate;
    const sameEffectiveDate = Boolean(currentDeployment && deploymentForm.effective_from === currentDeployment.effective_from);
    const isPlatformOwner = access?.roleCodes.includes("platform_owner") === true;
    if (rateChanged && !canChangeRate) return setDeploymentError("You do not have permission to change the wage rate.");
    if (rateChanged && sameEffectiveDate && !isPlatformOwner) return setDeploymentError("Only the Platform Owner can correct an existing wage rate.");
    if (worker.status === "inactive" && !canReactivate) {
      return setDeploymentError("Labour Manage permission is required to reactivate an inactive labourer.");
    }
    if (worker.status === "inactive" && !window.confirm("This worker is inactive. Continue to create a new assignment and a reactivation history entry? Previous history will be preserved.")) {
      return;
    }
    if (manageStatus === "inactive") {
      if (assignmentChanged || nextRate !== currentRate) return setDeploymentError("Status and assignment/rate changes cannot be saved together. Save the assignment first, then change status.");
      return deactivateWorker();
    }
    if (worker.status === "inactive" || !currentDeployment) return saveDeployment();
    if (assignmentChanged && nextRate !== currentRate) {
      if (deploymentForm.commercial_model !== "daily_wage") return setDeploymentError("Rate changes are supported only for Daily Wage deployments.");
      const combinedRate = { base_rate: String(deploymentForm.wage_rate), effective_from: deploymentForm.effective_from, reason: deploymentForm.deployment_reason };
      return saveDeployment(combinedRate);
    }
    if (assignmentChanged) return saveDeployment();
    if (nextRate !== currentRate) {
      if (deploymentForm.commercial_model !== "daily_wage") return setDeploymentError("Rate changes are supported only for Daily Wage deployments.");
      const nextRateForm = { base_rate: String(deploymentForm.wage_rate || ""), effective_from: deploymentForm.effective_from, reason: deploymentForm.deployment_reason };
      setRateForm(nextRateForm);
      return saveRateChange(nextRateForm, Boolean(isPlatformOwner && sameEffectiveDate));
    }
    return setDeploymentError("No supported Manage Work change was selected.");
  }

  async function saveDateCorrection() {
    setDateCorrectionError("");
    if (!currentDeployment?.id) return setDateCorrectionError("No current deployment is available.");
    if (!dateCorrection.effective_from) return setDateCorrectionError("Corrected effective date is required.");
    if (dateCorrection.reason.trim().length < 10) return setDateCorrectionError("A correction reason of at least 10 characters is required.");
    const response = await fetch(`/api/labour/workers/${params.id}/deployment-date-correction`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${await token()}` },
      body: JSON.stringify({ deployment_id: currentDeployment.id, corrected_effective_from: dateCorrection.effective_from, reason: dateCorrection.reason }),
    });
    const payload = await parsePayload(response);
    if (!response.ok) return setDateCorrectionError(payload.error || "Could not correct deployment date.");
    setShowDateCorrection(false);
    setDateCorrection({ effective_from: "", reason: "" });
    setSuccess("Deployment effective date corrected successfully.");
    await load();
  }

  const worker = data?.worker;
  function closeDeploymentForm() {
    setShowDeploymentForm(false);
    setDeploymentError("");
    if (worker?.status === "inactive" && activationSource === "registration") router.push("/labour/workers/new");
    else if (worker?.status === "inactive") router.replace(`/labour/workers/${worker.id}`);
  }

  useEffect(() => {
    if (worker?.status !== "inactive" || searchParams.get("activate") !== "1" || !canReactivate || showDeploymentForm) return;
    openDeploymentForm();
  }, [worker?.id, worker?.status, canReactivate, showDeploymentForm, searchParams]);

  const deployments = data?.deployments || [];
  const documents = data?.documents || [];
  const wageRates = data?.wage_rates || [];
  const currentDeployment = deployments.find((deployment: any) => deployment.status === "active" && !deployment.effective_to);
  const previousDeployment = currentDeployment || deployments[0] || null;
  const inactiveLog = (data?.activity || []).find((log: any) => {
    const values = log.new_values || {};
    return values.status === "inactive" || values.new_status === "inactive";
  });
  const inactiveValues = inactiveLog?.new_values || {};
  const contractorName = worker?.labour_contractor_profiles?.vendors?.vendor_name || null;
  const deploymentContractorId = deploymentForm.contractor_profile_id || worker?.current_contractor_profile_id || "";
  const deploymentSites = lookups.sites || [];
  const deploymentWorkOrders = commercialWorkOrders;
  const deploymentManpowerWorkOrders = (lookups.manpower_work_orders || []).filter((mwo: any) => {
    if (mwo.status !== "approved") return false;
    if (deploymentForm.company_id && mwo.company_id !== deploymentForm.company_id) return false;
    if (deploymentForm.site_id && mwo.site_id !== deploymentForm.site_id) return false;
    if (deploymentContractorId && mwo.contractor_profile_id !== deploymentContractorId) return false;
    if (deploymentForm.effective_from && mwo.effective_from > deploymentForm.effective_from) return false;
    if (deploymentForm.effective_from && mwo.effective_to && mwo.effective_to < deploymentForm.effective_from) return false;
    const hasActiveRate = (mwo.manpower_work_order_rates || []).some((rate: any) =>
      rate.status === "active"
      && rate.labour_trade_id === deploymentForm.labour_trade_id
      && (!deploymentForm.effective_from || !rate.effective_from || rate.effective_from <= deploymentForm.effective_from)
      && (!deploymentForm.effective_from || !rate.effective_to || rate.effective_to >= deploymentForm.effective_from),
    );
    if (!hasActiveRate) return false;
    return true;
  });
  const validDailyWorkOrders = deploymentWorkOrders.filter((workOrder: any) => workOrder.wo_type === "Daily Wage");
  const hasDailyWageFilters = Boolean(deploymentForm.company_id && deploymentForm.site_id && deploymentForm.effective_from);
  const noApprovedDailyWorkOrderAvailable = deploymentForm.commercial_model === "daily_wage" && hasDailyWageFilters && validDailyWorkOrders.length === 0;

  useEffect(() => {
    if (!showDeploymentForm || deploymentForm.commercial_model !== "daily_wage") return;
    const selectedStillValid = validDailyWorkOrders.some((workOrder: any) => workOrder.id === deploymentForm.work_order_id);
    const nextId = validDailyWorkOrders.length === 1 ? validDailyWorkOrders[0].id : selectedStillValid ? deploymentForm.work_order_id : "";
    if (nextId !== deploymentForm.work_order_id) {
      setDeploymentForm((current) => ({ ...current, work_order_id: nextId, manpower_work_order_id: "" }));
    }
  }, [showDeploymentForm, deploymentForm.commercial_model, deploymentForm.company_id, deploymentForm.site_id, deploymentForm.effective_from, deploymentForm.work_order_id, validDailyWorkOrders]);

  if (!worker) return <section className="p-8 text-sm text-slate-500">{error || "Loading labourer..."}</section>;

  function openDeploymentForm() {
    setError("");
    setSuccess("");
    setDeploymentError("");
    setCommercialWorkOrders([]);
    setCommercialWorkOrdersError("");
    setRateForm(emptyRateForm);
    setManageStatus(worker.status);
    // After reactivation, load() replaces data with the latest worker and
    // deployment rows. Active transfers must initialize from that current row,
    // not the pre-reactivation historical assignment.
    const latestDeployment = worker.status === "inactive" ? previousDeployment : currentDeployment;
    setDeploymentForm({
      ...emptyDeploymentForm,
      contractor_profile_id: worker.current_contractor_profile_id || latestDeployment?.contractor_profile_id || "",
      company_id: latestDeployment?.company_id || "",
      site_id: latestDeployment?.site_id || "",
      work_order_id: latestDeployment?.work_order_id || "",
      labour_trade_id: latestDeployment?.labour_trade_id || worker.labour_trade_id || "",
      skill_level: latestDeployment?.skill_level || worker.skill_level || "",
      commercial_model: latestDeployment?.commercial_model || "contract_basis",
      wage_rate: latestDeployment?.wage_rate ?? latestDeployment?.daily_rate ? String(latestDeployment.wage_rate ?? latestDeployment.daily_rate) : "",
      effective_from: "",
      deployment_reason: "",
    });
    setShowDeploymentForm(true);
  }

  return (
    <section className="min-h-screen bg-[#f6f3f5] px-6 py-7 md:px-10">
      <div className="mx-auto max-w-[1400px] space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-white p-5 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border bg-slate-100 text-2xl font-semibold">
              {photoUrl ? <img src={photoUrl} alt={worker.worker_name} className="h-full w-full object-cover" /> : worker.worker_name?.charAt(0) || "L"}
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.28em] text-sky-600">Labour Master</p>
              <h1 className="text-3xl font-semibold">{worker.worker_name}</h1>
              <p className="text-sm text-slate-600">{formatLabourCode(worker.labour_code)} · {worker.father_or_husband_name || "No father/husband name"}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {worker.current_contractor_profile_id && <Link href={`/labour/contractors/${worker.current_contractor_profile_id}`} className="inline-flex h-11 items-center rounded-lg border bg-white px-4 text-sm font-semibold">Open Contractor</Link>}
            {((worker.status === "inactive" ? canReactivate : canDeploy) || (canEdit && worker.status === "active")) && <button onClick={openDeploymentForm} className="inline-flex h-11 items-center gap-2 rounded-lg border bg-white px-4 text-sm font-semibold"><Plus className="h-4 w-4" />Manage Work</button>}
            {canEdit && <Link href={`/labour/workers/${worker.id}/edit`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-slate-950 px-4 text-sm font-semibold text-white"><Pencil className="h-4 w-4" /> Edit Personal Info</Link>}
            {canDelete && <button type="button" onClick={() => deleteWorker(worker)} className="inline-flex h-11 items-center gap-2 rounded-lg border border-red-200 bg-white px-4 text-sm font-semibold text-red-600"><Trash2 className="h-4 w-4" /> Delete</button>}
          </div>
        </header>
        {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</div>}
        {success && <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm font-semibold text-green-700">{success}</div>}

        <div className="rounded-lg border bg-white shadow-sm">
          <div className="flex flex-wrap border-b px-4">
            {tabs.map((tab) => <button key={tab} onClick={() => setActiveTab(tab)} className={`px-4 py-3 text-sm font-semibold ${activeTab === tab ? "border-b-2 border-slate-950 text-slate-950" : "text-slate-500"}`}>{tab}</button>)}
          </div>

          {activeTab === "Overview" && (
            <div className="grid gap-5 p-5 lg:grid-cols-[1fr_360px]">
              <Card title="Overview">
                <Info label="Labour Code" value={formatLabourCode(worker.labour_code)} />
                <Info label="Name" value={worker.worker_name} />
                <Info label="Father/Husband Name" value={worker.father_or_husband_name} />
                <Info label="Gender" value={worker.gender} />
                <Info label="Date of Birth" value={formatDate(worker.date_of_birth)} />
                <Info label="Contractor" value={contractorName || "Not Assigned"} />
                <Info label="Category" value={worker.labour_trades?.trade_name || worker.trade} />
                <Info label="Mobile" value={worker.mobile_number} />
                <Info label="Alternate Mobile" value={worker.alternate_mobile_number} />
                <Info label="Aadhaar" value={fullAadhaar(worker.aadhaar_number)} />
                <Info label="UAN" value={worker.uan_number} />
                <Info label="ESI" value={worker.esi_number} />
                <Info label="Bank Name" value={worker.bank_name} />
                <Info label="Joining Date" value={formatDate(worker.date_of_joining)} />
                <Info label="Status" value={labelFromCode(worker.status)} />
                {worker.status === "inactive" && <Info label="Inactive Effective Date" value={formatDate(inactiveValues.effective_date)} />}
                {worker.status === "inactive" && <Info label="Inactive Reason" value={inactiveValues.reason || inactiveLog?.description || "Recorded in activity history"} />}
                {worker.status === "inactive" && <Info label="Marked Inactive By" value={inactiveLog?.created_by_name || inactiveLog?.created_by_email || "-"} />}
                {worker.status === "inactive" && <Info label="Marked Inactive At" value={formatDateTime(inactiveLog?.created_at)} />}
              </Card>
              <Card title="Current Site & Contractor">
                {currentDeployment ? (
                  <>
                    <Info label="Company" value={currentDeployment.companies?.company_name} />
                    <Info label="Site" value={currentDeployment.sites?.site_name} />
                    <Info label="Contractor" value={currentDeployment.labour_contractor_profiles?.vendors?.vendor_name || contractorName || "Not Assigned"} />
                    <Info label="Payment Model" value={paymentModelLabel(currentDeployment.commercial_model)} />
                    <Info className="min-w-0" label="Work Order" value={workOrderLabel(currentDeployment.work_orders || worker.current_work_orders)} />
                    <Info className="min-w-0" label="Daily Rate" value={currentDeployment.commercial_model === "daily_wage" ? formatCurrency(currentDeployment.daily_rate) : "Not Applicable"} />
                    <Info label="Category" value={currentDeployment.labour_trades?.trade_name || currentDeployment.trade} />
                    <Info label="Effective From" value={formatDate(currentDeployment.effective_from)} />
                    {canCorrectDeploymentDate && <button type="button" onClick={() => { setDateCorrectionError(""); setShowDateCorrection(true); }} className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">Correct Deployment Date</button>}
                  </>
                ) : (
                  <p className="text-sm font-semibold text-slate-600">Not Deployed</p>
                )}
              </Card>
            </div>
          )}

          {activeTab === "Documents" && (
            <div className="p-5">
              {canUpload && <div className="mb-4 grid gap-3 rounded-lg border bg-slate-50 p-3 md:grid-cols-[220px_1fr_auto]">
                <select value={documentType} onChange={(event) => setDocumentType(event.target.value)} className="h-10 rounded-lg border px-3 text-sm">{LABOUR_DOCUMENT_TYPES.map((type) => <option key={type}>{type}</option>)}</select>
                <label className="flex h-10 cursor-pointer items-center rounded-lg border bg-white px-3 text-sm font-semibold">
                  Choose File
                  <input key={fileInputKey} type="file" onChange={(event) => setFile(event.target.files?.[0] || null)} className="hidden" />
                  {file && <span className="ml-3 font-normal text-slate-500">Selected: {file.name}</span>}
                </label>
                <button type="button" onClick={uploadDoc} disabled={!documentType || !file || uploading} className="inline-flex h-10 items-center gap-2 rounded-lg bg-slate-950 px-3 text-sm font-semibold text-white disabled:opacity-60"><FileUp className="h-4 w-4" /> {uploading ? "Uploading..." : "Upload"}</button>
              </div>}
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr>{["Type", "File Name", "Uploaded At", "Uploaded By", "Open", "Delete"].map((heading) => <th key={heading} className="px-3 py-3">{heading}</th>)}</tr></thead>
                  <tbody className="divide-y">
                    {documents.map((doc: any) => <tr key={doc.id}><td className="px-3 py-3 font-semibold">{doc.document_type} v{doc.version}{doc.is_active ? "" : " (inactive)"}</td><td className="px-3 py-3">{doc.original_file_name || doc.document_name || "-"}</td><td className="px-3 py-3">{formatDateTime(doc.uploaded_at)}</td><td className="px-3 py-3">{doc.uploaded_by_name || "-"}</td><td className="px-3 py-3"><button type="button" onClick={() => openDoc(doc.id)} className="rounded-md border px-3 py-1">Open</button></td><td className="px-3 py-3">{canDeleteDocs && <button type="button" onClick={() => deleteDoc(doc.id)} className="rounded-md border border-red-200 px-3 py-1 text-red-600">Delete</button>}</td></tr>)}
                    {!documents.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">No documents uploaded.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === "Transfer History" && (
            <div className="space-y-5 p-5">
              <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr>{["Company", "Site", "Model", "Work Order", "Category", "From", "To", "Status", "Reason"].map((heading) => <th key={heading} className="px-3 py-3">{heading}</th>)}</tr></thead>
                <tbody className="divide-y">
                  {deployments.map((deployment: any) => <tr key={deployment.id}><td className="px-3 py-3">{deployment.companies?.company_name || "-"}</td><td className="px-3 py-3">{deployment.sites?.site_name || "-"}</td><td className="px-3 py-3">{paymentModelLabel(deployment.commercial_model)}</td><td className="px-3 py-3">{assignmentLabel(deployment)}</td><td className="px-3 py-3">{deployment.labour_trades?.trade_name || deployment.trade || "-"}</td><td className="px-3 py-3">{formatDate(deployment.effective_from)}</td><td className="px-3 py-3">{deployment.effective_to ? formatDate(deployment.effective_to) : "Current"}</td><td className="px-3 py-3">{labelFromCode(deployment.status)}</td><td className="px-3 py-3">{deployment.deployment_reason || deployment.transfer_reason || "-"}</td></tr>)}
                  {!deployments.length && <tr><td colSpan={9} className="px-3 py-8 text-center text-slate-500">No deployments recorded.</td></tr>}
                </tbody>
              </table>
              </div>
              <section className="rounded-lg border">
                <div className="border-b bg-slate-50 px-3 py-3 text-sm font-semibold">Rate History</div>
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr>{["Rate", "Effective From", "Effective To", "Status", "Reason", "Changed By", "Changed At", "Company", "Site", "Work Order", "Category"].map((heading) => <th key={heading} className="px-3 py-3">{heading}</th>)}</tr></thead>
                    <tbody className="divide-y">
                      {wageRates.map((rate: any) => <tr key={rate.id}><td className="px-3 py-3">{formatCurrency(rate.base_rate)}</td><td className="px-3 py-3">{formatDate(rate.effective_from)}</td><td className="px-3 py-3">{rate.effective_to ? formatDate(rate.effective_to) : "Current"}</td><td className="px-3 py-3">{labelFromCode(rate.status)}</td><td className="px-3 py-3">{rate.reason || "-"}</td><td className="px-3 py-3">{rate.created_by_name || rate.created_by_email || "-"}</td><td className="px-3 py-3">{formatDateTime(rate.created_at)}</td><td className="px-3 py-3">{rate.companies?.company_name || "-"}</td><td className="px-3 py-3">{rate.sites?.site_name || "-"}</td><td className="px-3 py-3">{workOrderLabel(rate.work_orders)}</td><td className="px-3 py-3">{rate.labour_trades?.trade_name || "-"}</td></tr>)}
                      {!wageRates.length && <tr><td colSpan={11} className="px-3 py-8 text-center text-slate-500">No rate changes recorded.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === "Activity" && (
            <div className="overflow-x-auto p-5">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr>{["Date", "User", "Action", "Changed", "Reason", "Details"].map((heading) => <th key={heading} className="px-3 py-3">{heading}</th>)}</tr></thead>
                <tbody className="divide-y">
                  {(data.activity || []).slice(0, activityLimit).map((log: any) => <tr key={log.id}><td className="px-3 py-3">{formatDateTime(log.created_at)}</td><td className="px-3 py-3">{log.created_by_name || log.created_by_email || "-"}</td><td className="px-3 py-3">{labelFromCode(log.action)}</td><td className="px-3 py-3">{changedFieldCount(log)} fields changed</td><td className="px-3 py-3">{log.description || "-"}</td><td className="px-3 py-3"><button onClick={() => setExpandedActivity((current) => ({ ...current, [log.id]: !current[log.id] }))} className="rounded-md border px-3 py-1">{expandedActivity[log.id] ? "Hide Details" : "View Details"}</button>{expandedActivity[log.id] && <pre className="mt-2 max-w-md whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs">{activityDetails(log)}</pre>}</td></tr>)}
                  {!data.activity?.length && <tr><td colSpan={6} className="px-3 py-8 text-center text-slate-500">No activity recorded.</td></tr>}
                </tbody>
              </table>
              {(data.activity || []).length > activityLimit && <button onClick={() => setActivityLimit((limit) => limit + 10)} className="mt-3 rounded-lg border px-4 py-2 text-sm font-semibold">Load More</button>}
            </div>
          )}
        </div>
      </div>

      {showDeploymentForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white p-5 shadow-xl">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">Manage Work</h2><p className="mt-1 text-sm text-slate-500">Manage assignment, daily rate, transfer, deactivation, or reactivation while preserving work history.</p>
              {worker.status === "inactive" && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><strong>This worker is inactive.</strong> Continuing will create a new assignment and a reactivation history entry; prior assignments and wage-rate history will be preserved.</div>}
              {currentDeployment && <p className="mt-1 text-sm text-slate-500">Current deployment started on {formatDate(currentDeployment.effective_from)}. New deployment must start after {formatDate(currentDeployment.effective_from)}.</p>}
            </div>
            {worker.status !== "inactive" && <button onClick={closeDeploymentForm} className="rounded-lg border px-3 py-2 text-sm font-semibold">Cancel</button>}
          </div>
          {(deploymentError || commercialWorkOrdersError) && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{deploymentError || commercialWorkOrdersError}</div>}
          {canChangeDeployment && <div className="grid gap-3 md:grid-cols-2">
            {worker.status === "inactive" && <section className="rounded-lg border bg-slate-50 p-3 text-sm md:col-span-2"><h3 className="font-semibold text-slate-800">Previous Assignment</h3><div className="mt-2 grid gap-2 text-slate-600 sm:grid-cols-3"><Info label="Company" value={previousDeployment?.companies?.company_name || "Not recorded"} /><Info label="Site" value={previousDeployment?.sites?.site_name || "Not recorded"} /><Info label="Contractor" value={previousDeployment?.labour_contractor_profiles?.vendors?.vendor_name || contractorName || "Not recorded"} /></div></section>}
            <label className="text-sm font-semibold text-slate-700">Contractor *<select value={deploymentForm.contractor_profile_id} onChange={(event) => { setDeploymentError(""); setCommercialWorkOrdersError(""); setCommercialWorkOrders([]); setDeploymentForm({ ...deploymentForm, contractor_profile_id: event.target.value, work_order_id: "", manpower_work_order_id: "" }); }} className="mt-1 h-11 w-full rounded-lg border px-3"><option value="">Select Contractor</option>{lookups.contractors.map((contractor: any) => <option key={contractor.id} value={contractor.id}>{contractor.vendors?.vendor_name || contractor.contractor_code || "Contractor"}</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-700">Payment Model<select value={deploymentForm.commercial_model} onChange={(event) => { setDeploymentError(""); setCommercialWorkOrdersError(""); setCommercialWorkOrders([]); setDeploymentForm({ ...deploymentForm, commercial_model: event.target.value, work_order_id: "", manpower_work_order_id: "" }); }} className="mt-1 h-11 w-full rounded-lg border px-3"><option value="daily_wage">Daily Wage</option><option value="contract_basis">Contractual Labour</option></select></label>
            <label className="text-sm font-semibold text-slate-700">Company<select value={deploymentForm.company_id} onChange={(event) => { setDeploymentError(""); setCommercialWorkOrdersError(""); setDeploymentForm({ ...deploymentForm, company_id: event.target.value, work_order_id: "", manpower_work_order_id: "" }); }} className="mt-1 h-11 w-full rounded-lg border px-3"><option value="">Select Company</option>{lookups.companies.map((company: any) => <option key={company.id} value={company.id}>{company.company_name}</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-700">Site<select value={deploymentForm.site_id} onChange={(event) => { setDeploymentError(""); setCommercialWorkOrdersError(""); setDeploymentForm({ ...deploymentForm, site_id: event.target.value, work_order_id: "", manpower_work_order_id: "" }); }} className="mt-1 h-11 w-full rounded-lg border px-3"><option value="">Select Site</option>{deploymentSites.map((site: any) => <option key={site.id} value={site.id}>{site.site_name}</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-700">Labour Category<select value={deploymentForm.labour_trade_id} onChange={(event) => setDeploymentForm({ ...deploymentForm, labour_trade_id: event.target.value })} className="mt-1 h-11 w-full rounded-lg border px-3"><option value="">Select Labour Category</option>{lookups.trades.map((trade: any) => <option key={trade.id} value={trade.id}>{trade.trade_name}</option>)}</select></label>
            <label className="text-sm font-semibold text-slate-700">Status<select value={manageStatus} onChange={(event) => setManageStatus(event.target.value)} className="mt-1 h-11 w-full rounded-lg border px-3"><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
            <label className="text-sm font-semibold text-slate-700">Effective From<input type="date" value={deploymentForm.effective_from} onChange={(event) => { setDeploymentError(""); setCommercialWorkOrdersError(""); setDeploymentForm({ ...deploymentForm, effective_from: event.target.value, manpower_work_order_id: "" }); }} className="mt-1 h-11 w-full rounded-lg border px-3" /></label>
            {deploymentForm.commercial_model === "contract_basis" && <label className="text-sm font-semibold text-slate-700 md:col-span-2">Approved Manpower Work Order<select value={deploymentForm.manpower_work_order_id} onChange={(event) => setDeploymentForm({ ...deploymentForm, manpower_work_order_id: event.target.value })} className="mt-1 h-11 w-full rounded-lg border px-3"><option value="">{deploymentManpowerWorkOrders.length ? "Select Approved Manpower Work Order" : "No approved Manpower Work Order available"}</option>{deploymentManpowerWorkOrders.map((mwo: any) => <option key={mwo.id} value={mwo.id}>{mwo.manpower_wo_number} · {mwo.title}</option>)}</select></label>}
            {(deploymentForm.commercial_model === "contract_basis" || deploymentForm.commercial_model === "daily_wage") && <label className="text-sm font-semibold text-slate-700 md:col-span-2">{deploymentForm.commercial_model === "daily_wage" ? "Approved Daily Wage Work Order" : "Commercial Work Order"}<select value={deploymentForm.work_order_id} disabled={commercialWorkOrdersLoading || Boolean(deploymentForm.company_id && deploymentForm.site_id && !commercialWorkOrdersLoading && !deploymentWorkOrders.length)} onChange={(event) => { setDeploymentError(""); setCommercialWorkOrdersError(""); setDeploymentForm({ ...deploymentForm, work_order_id: event.target.value, manpower_work_order_id: "" }); }} className="mt-1 h-11 w-full rounded-lg border px-3 disabled:bg-slate-100 disabled:text-slate-500"><option value="">{commercialWorkOrdersLoading ? "Loading approved Work Orders..." : deploymentForm.commercial_model === "daily_wage" ? (noApprovedDailyWorkOrderAvailable ? "No approved Daily Wage Work Order available" : validDailyWorkOrders.length === 1 ? "Selected automatically" : "Select Approved Daily Wage Work Order") : "Select Commercial Work Order"}</option>{(deploymentForm.commercial_model === "daily_wage" ? validDailyWorkOrders : deploymentWorkOrders).map((wo: any) => <option key={wo.id} value={wo.id}>{wo.wo_number}{wo.wo_type ? ` — ${wo.wo_type}` : ""}</option>)}</select>{noApprovedDailyWorkOrderAvailable && <span className="mt-1 block text-xs font-normal text-red-700">No approved Daily Wage Work Order is available for the selected contractor, site and date.</span>}</label>}
            {deploymentForm.commercial_model === "daily_wage" && <>
              <label className="text-sm font-semibold text-slate-700">Wage Rate *<input type="number" min="0" step="0.01" value={deploymentForm.wage_rate} onChange={(event) => setDeploymentForm({ ...deploymentForm, wage_rate: event.target.value })} className="mt-1 h-11 w-full rounded-lg border px-3" /></label>
            </>}
            <label className="text-sm font-semibold text-slate-700 md:col-span-2">{worker.status === "inactive" ? "Reactivation Reason *" : currentDeployment ? "Transfer Reason *" : "Reason (Optional)"}<input value={deploymentForm.deployment_reason} onChange={(event) => setDeploymentForm({ ...deploymentForm, deployment_reason: event.target.value })} className="mt-1 h-11 w-full rounded-lg border px-3" /></label>
          </div>}
          <div className="mt-5 flex justify-end gap-2">
            <button onClick={closeDeploymentForm} className="rounded-lg border px-4 py-2 text-sm font-semibold">Cancel</button>
            {(canChangeDeployment || canEdit) && <button onClick={() => void saveManageWork()} className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white">Save</button>}
          </div>
        </div>
      </div>}
      {showDateCorrection && currentDeployment && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
          <h2 className="text-xl font-semibold">Correct Deployment Date</h2>
          <p className="mt-2 text-sm text-slate-600">Change {formatDate(currentDeployment.effective_from)} to the corrected effective date. This updates deployment master history only.</p>
          {dateCorrectionError && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{dateCorrectionError}</div>}
          <label className="mt-4 block text-sm font-semibold text-slate-700">Corrected Effective Date<input type="date" value={dateCorrection.effective_from} onChange={(event) => setDateCorrection({ ...dateCorrection, effective_from: event.target.value })} className="mt-1 h-11 w-full rounded-lg border px-3" /></label>
          <label className="mt-3 block text-sm font-semibold text-slate-700">Correction Reason *<textarea value={dateCorrection.reason} onChange={(event) => setDateCorrection({ ...dateCorrection, reason: event.target.value })} className="mt-1 min-h-24 w-full rounded-lg border px-3 py-2" /></label>
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setShowDateCorrection(false)} className="rounded-lg border px-4 py-2 text-sm font-semibold">Cancel</button><button type="button" onClick={saveDateCorrection} className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white">Save Correction</button></div>
        </div>
      </div>}
    </section>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-lg border bg-white p-5"><h2 className="mb-4 text-lg font-semibold">{title}</h2><div className="grid gap-3 md:grid-cols-2">{children}</div></section>;
}

function Info({ label, value, className }: { label: string; value?: string | null; className?: string }) {
  return <div className={className}><p className="text-xs font-bold uppercase text-slate-500">{label}</p><p className={`font-semibold ${label === "Work Order" ? "break-words [overflow-wrap:anywhere]" : label === "Daily Rate" ? "whitespace-nowrap" : ""}`}>{value || "-"}</p></div>;
}

function activityDetails(log: any) {
  const oldValues = log.old_values || {};
  const newValues = log.new_values || {};
  const keys = Array.from(new Set([...Object.keys(oldValues), ...Object.keys(newValues)]))
    .filter((key) => !key.endsWith("_id") && !["id", "organization_id", "company_id", "site_id"].includes(key))
    .filter((key) => JSON.stringify(oldValues[key]) !== JSON.stringify(newValues[key]));
  if (!keys.length) return log.description || "No field-level changes recorded.";
  return keys.slice(0, 12).map((key) => `${labelFromCode(key)}: ${oldValues[key] ?? "Not set"} → ${newValues[key] ?? "Not set"}`).join("\n");
}
