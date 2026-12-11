"use client";
import { useState } from "react";
import { apiFetchWithToken, getAccessToken } from "@/components/hr/hrClient";

export default function VendorQuotationButton({ id }: { id: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    setBusy(true); setError("");
    try {
      const token = await getAccessToken();
      const preview = await apiFetchWithToken(`/api/procurement/requisitions/${id}/vendor-quotation-xlsx?preview=1`, token);
      const option = preview.options?.[0];
      if (!option || preview.options.length !== 1) throw new Error("Select the applicable GST registration before downloading.");
      const delivery = option.deliveries?.[0];
      const query = new URLSearchParams({ gst_registration_id: option.gstId, ...(delivery?.id ? { delivery_id: delivery.id } : {}) });
      const response = await fetch(`/api/procurement/requisitions/${id}/vendor-quotation-xlsx?${query}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" } });
      if (!response.ok) throw new Error((await response.json()).error || "Unable to download quotation.");
      const blob = await response.blob(); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "vendor-quotation.xlsx"; link.click(); URL.revokeObjectURL(url);
    } catch (e: any) { setError(e.message || "Unable to download quotation."); } finally { setBusy(false); }
  }
  return <span><button type="button" onClick={() => void download()} disabled={busy} className="rounded-xl border px-3 py-2 text-sm font-semibold">{busy ? "Preparing…" : "Download Vendor Quotation"}</button>{error && <span className="ml-2 text-xs text-red-700">{error}</span>}</span>;
}
