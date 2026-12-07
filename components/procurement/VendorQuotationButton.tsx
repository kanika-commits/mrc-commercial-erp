"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";
import { getAccessToken } from "@/components/hr/hrClient";

export default function VendorQuotationButton({ requisitionId }: { requisitionId?: string }) {
  const [open, setOpen] = useState(false);
  const [billTo, setBillTo] = useState("");
  const [shipTo, setShipTo] = useState("");
  const [gstin, setGstin] = useState("");
  const [source, setSource] = useState("");
  const [gstOptions, setGstOptions] = useState<any[]>([]);
  const [gstRegistrationId, setGstRegistrationId] = useState("");
  const [deliveryOptions, setDeliveryOptions] = useState<any[]>([]);
  const [deliveryId, setDeliveryId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const detailHeader = Array.from(document.querySelectorAll("header")).find((header) => header.querySelector("h1") && header.querySelector('a[href="/purchase/requisitions"]'));
    const actionRow = detailHeader?.querySelector("h1")?.parentElement?.nextElementSibling;
    if (!actionRow) return;
    const slot = document.createElement("span");
    slot.className = "relative inline-flex";
    const deleteButton = Array.from(actionRow.querySelectorAll("button")).find((button) => button.textContent?.includes("Delete"));
    actionRow.insertBefore(slot, deleteButton || null);
    queueMicrotask(() => setTarget(slot));
    return () => slot.remove();
  }, []);
  useEffect(() => {
    if (!open || billTo || shipTo) return;
    const id = requisitionId || window.location.pathname.split("/").filter(Boolean).pop();
    if (!id) return;
    void getAccessToken().then((token) => fetch(`/api/procurement/requisitions/${id}/vendor-quotation-xlsx?preview=1`, { headers: { Authorization: `Bearer ${token}` } })).then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error || "Unable to resolve GST Master addresses."); const options = result.options || []; setGstOptions(options); if (options.length === 1) { setGstRegistrationId(options[0].gstId); setBillTo(options[0].billTo || ""); setGstin(options[0].gstin || ""); setDeliveryOptions(options[0].deliveries || []); if ((options[0].deliveries || []).length === 1) { setDeliveryId(options[0].deliveries[0].id); setShipTo(options[0].deliveries[0].label || ""); } } setSource(result.source || "GST Master"); }).catch((e: unknown) => setError(e instanceof Error ? e.message : "Unable to resolve GST Master addresses."));
  }, [open, billTo, shipTo, requisitionId]);
  async function downloadWorkbook() {
    setLoading(true); setError("");
    try {
      const id = requisitionId || window.location.pathname.split("/").filter(Boolean).pop();
      const token = await getAccessToken();
      const query = new URLSearchParams({ gst_registration_id: gstRegistrationId, delivery_id: deliveryId });
      const response = await fetch(`/api/procurement/requisitions/${id}/vendor-quotation-xlsx?${query.toString()}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
      if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || "Unable to generate the workbook."); }
      const blob = await response.blob();
      if (blob.size < 100 || !blob.type.includes("spreadsheetml.sheet")) throw new Error("The server returned an invalid Excel workbook.");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = response.headers.get("content-disposition")?.match(/filename="?([^";]+)"?/i)?.[1] || "vendor-quotation-request.xlsx"; document.body.appendChild(anchor); anchor.click(); anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setOpen(false);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : "Unable to generate the workbook."); } finally { setLoading(false); }
  }
  const content = <>
    <button type="button" onClick={() => { setError(""); setOpen(true); }} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"><Download className="h-4 w-4" />Download Vendor Quotation Excel</button>
    {open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-label="Vendor quotation workbook"><div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><h2 className="text-lg font-bold text-slate-950">Vendor Quotation Workbook</h2><p className="mt-1 text-sm text-slate-600">Select saved master records. To correct an address, update the GST or site master.</p><p className="mt-2 text-xs text-slate-500">Source: {source || "GST Master"}</p></div><button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-lg border p-2"><X className="h-4 w-4" /></button></div><div className="mt-5 grid gap-4 md:grid-cols-2"><label className="text-sm font-semibold text-slate-700">Bill To<select value={gstRegistrationId} onChange={(event) => { const option = gstOptions.find((item) => item.gstId === event.target.value); setGstRegistrationId(event.target.value); setGstin(option?.gstin || ""); setBillTo(option?.billTo || ""); setDeliveryOptions(option?.deliveries || []); setDeliveryId(""); setShipTo(""); }} className="mt-1 w-full rounded-xl border px-3 py-2 font-normal"><option value="">{gstOptions.length ? "Select GST registration / billing address" : "No applicable GST billing address"}</option>{gstOptions.map((option) => <option key={option.gstId} value={option.gstId}>{option.gstin} — {option.billTo}</option>)}</select></label><label className="text-sm font-semibold text-slate-700">Ship To<select value={deliveryId} onChange={(event) => { const option = deliveryOptions.find((item) => item.id === event.target.value); setDeliveryId(event.target.value); setShipTo(option?.label || ""); }} disabled={!gstRegistrationId} className="mt-1 w-full rounded-xl border px-3 py-2 font-normal"><option value="">{!gstRegistrationId ? "Select Bill To first" : deliveryOptions.length ? "Select saved delivery address" : "No delivery address configured for this site"}</option>{deliveryOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label></div><div className="mt-3 grid gap-2 text-xs text-slate-500 md:grid-cols-2"><p>{gstOptions.length ? "Bill To is sourced from the applicable company/state GST registration." : "Configure an active GST registration and billing address for this company and site state."}</p><p>{deliveryOptions.length ? "Ship To is sourced from saved addresses for the selected site." : "Configure a saved delivery address for the selected site."}</p></div>{gstin && <p className="mt-2 text-xs text-slate-500">Selected GSTIN: <span className="font-semibold text-slate-700">{gstin}</span></p>}{error && <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}<div className="mt-5 flex justify-end gap-3"><button type="button" onClick={() => setOpen(false)} className="rounded-xl border px-4 py-2 text-sm font-semibold">Cancel</button><button type="button" onClick={() => void downloadWorkbook()} disabled={loading || !gstin || !billTo || !shipTo || !gstRegistrationId || !deliveryId} className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><Download className="h-4 w-4" />{loading ? "Preparing workbook..." : "Download Excel"}</button></div></div></div>}
  </>;
  return target ? createPortal(content, target) : null;
}
