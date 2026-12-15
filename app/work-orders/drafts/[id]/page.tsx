"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

// Letterhead/storage-backed PDF generation can legitimately take longer than
// the draft metadata request. Match the working MRC detail-page budget so a
// slow but valid preview is not reported as a generation failure.
const REQUEST_TIMEOUT_MS = 30000;
const displayValue = (...values: unknown[]) => values.map((value) => String(value ?? "").trim()).find(Boolean) || "";
async function requestWithTimeout(path: string, headers: HeadersInit, label: string, controller: AbortController) {
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(path, { headers, signal: controller.signal });
  } catch (reason: any) {
    if (reason?.name === "AbortError") throw new Error(`${label} timed out. Please retry.`);
    throw reason;
  } finally {
    window.clearTimeout(timer);
  }
}

export default function WorkOrderDraftDetailPage() {
  const params = useParams<{ id: string }>();
  const draftId = params.id;
  const [draft, setDraft] = useState<any>(null);
  const [pdfUrl, setPdfUrl] = useState("");
  const [draftLoading, setDraftLoading] = useState(true);
  const [pdfLoading, setPdfLoading] = useState(true);
  const [error, setError] = useState("");
  const [pdfError, setPdfError] = useState("");
  const pdfRequestRef = useRef<AbortController | null>(null);
  const pdfUrlRef = useRef("");

  const loadDraft = useCallback(async (cancelled: { current: boolean }) => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error("Your session expired. Please log in again.");
    const response = await requestWithTimeout(`/api/work-orders/drafts/${encodeURIComponent(draftId)}`, { Authorization: `Bearer ${session.access_token}` }, "Work Order draft details", new AbortController());
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "The Work Order draft could not be loaded.");
    if (!cancelled.current) setDraft(payload);
  }, [draftId]);

  const loadPdf = useCallback(async () => {
    if (pdfRequestRef.current) return;
    const controller = new AbortController();
    pdfRequestRef.current = controller;
    setPdfLoading(true); setPdfError("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Your session expired. Please log in again.");
      const response = await requestWithTimeout(`/api/work-orders/drafts/${encodeURIComponent(draftId)}/preview`, { Authorization: `Bearer ${session.access_token}` }, "Work Order draft PDF", controller);
      const contentType = response.headers.get("content-type") || "";
      if (!response.ok) { const payload = await response.json().catch(() => ({})); throw new Error(payload.error || "The Work Order draft PDF could not be loaded."); }
      if (!contentType.toLowerCase().includes("application/pdf")) throw new Error("The Work Order draft preview did not return a PDF.");
      const url = URL.createObjectURL(await response.blob());
      setPdfUrl((previous) => { if (previous) URL.revokeObjectURL(previous); pdfUrlRef.current = url; return url; });
    } catch (reason: any) {
      if (!controller.signal.aborted) setPdfError(reason?.message || "The Work Order draft PDF could not be loaded.");
    } finally {
      if (pdfRequestRef.current === controller) pdfRequestRef.current = null;
      setPdfLoading(false);
    }
  }, [draftId]);

  const loadPage = useCallback(() => {
    let cancelled = false;
    setDraftLoading(true); setError("");
    void loadDraft({ current: cancelled }).catch((reason: any) => { if (!cancelled) setError(reason.message || "The Work Order draft could not be loaded."); }).finally(() => { if (!cancelled) setDraftLoading(false); });
    return () => { cancelled = true; };
  }, [loadDraft]);

  useEffect(() => loadPage(), [loadPage]);
  useEffect(() => {
    void loadPdf();
    return () => {
      const activeRequest = pdfRequestRef.current;
      pdfRequestRef.current = null;
      activeRequest?.abort();
      if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
    };
  }, [loadPdf]);

  const title = displayValue(draft?.wo_number, draft?.work_order_number) || "Work Order Draft";
  const vendor = displayValue(draft?.vendor_snapshot?.vendor_name, draft?.vendor_name, draft?.vendors?.vendor_name);
  const downloadName = `${String(draft?.wo_number || "work-order").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "work-order"}-draft.pdf`;
  return <main data-testid="work-order-draft-detail" className="mx-auto max-w-7xl space-y-5 p-6">
    <div className="space-y-4"><Link href="/work-orders" className="text-sm text-slate-600 hover:underline">Back to Work Orders</Link><div><h1 className="text-3xl font-bold">{title}</h1><p className="mt-2 text-sm text-amber-700">{vendor && `${vendor} · `}Draft — Not submitted</p></div><div className="flex flex-wrap gap-3"><Link href={`/work-orders/new/structured?draft=${encodeURIComponent(draftId)}`} className="rounded-lg border px-4 py-2 text-sm font-semibold">Edit Draft</Link><Link href={`/work-orders/new/structured?draft=${encodeURIComponent(draftId)}&submit=1`} className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white">Submit for Approval</Link>{pdfUrl && <a href={pdfUrl} download={downloadName} target="_blank" rel="noreferrer" className="rounded-lg border px-4 py-2 text-sm font-semibold">View / Download Work Order PDF</a>}</div></div>
    {error && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700" role="alert"><p>{error}</p><button type="button" onClick={loadPage} className="mt-3 rounded border border-red-300 bg-white px-3 py-2 font-semibold">Retry draft</button></div>}
    {!draftLoading && !error && pdfError && <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800" role="alert"><p>{pdfError}</p><button type="button" onClick={() => void loadPdf()} className="mt-3 rounded border border-amber-300 bg-white px-3 py-2 font-semibold">Retry PDF</button></div>}
    <section data-testid="work-order-draft-pdf-package" className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Work Order Package</h2><p className="mt-1 text-sm text-slate-500">Generated Work Order PDF and supporting documents.</p></div>{pdfUrl && <a href={pdfUrl} download={downloadName} target="_blank" rel="noreferrer" className="rounded-lg border px-3 py-2 text-sm font-semibold">View / Download Work Order PDF</a>}</div>{pdfUrl ? <div className="mt-4 space-y-3"><iframe data-testid="work-order-draft-pdf" title="Work Order draft PDF preview" src={pdfUrl} className="h-[78vh] min-h-[560px] w-full rounded-xl border bg-slate-100" /><a href={pdfUrl} download={downloadName} className="inline-flex text-sm font-semibold text-sky-700 hover:underline">Download PDF</a></div> : pdfLoading ? <p className="mt-4 rounded-xl border bg-slate-50 p-8 text-sm text-slate-500">Loading saved draft PDF…</p> : null}</section>
  </main>;
}
