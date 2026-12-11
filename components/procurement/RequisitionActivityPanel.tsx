"use client";

import { useState } from "react";
import { Clock3 } from "lucide-react";
import { apiFetch, formatDate } from "@/components/hr/hrClient";
import VendorQuotationButton from "@/components/procurement/VendorQuotationButton";

export default function RequisitionActivityPanel({ requisitionId }: { requisitionId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [activities, setActivities] = useState<any[]>([]);
  const [message, setMessage] = useState("");
  async function toggle() {
    const next = !open; setOpen(next);
    if (!next || activities.length) return;
    setLoading(true); setMessage("");
    try { const result = await apiFetch(`/api/procurement/requisitions/${requisitionId}/activity`); setActivities(result.activities || []); }
    catch (error: any) { setMessage(error.message || "Failed to load activity."); }
    finally { setLoading(false); }
  }
  return <section className="rounded-2xl border bg-white shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
      <button type="button" onClick={toggle} className="flex flex-1 items-center justify-between gap-3 text-left"><span><span className="block font-semibold text-slate-950">Activity / Audit Trail</span><span className="text-xs text-slate-500">Chronological Indent changes, approvals, attachments, and workflow events.</span></span><Clock3 className="h-5 w-5 text-slate-500" /></button>
      <VendorQuotationButton id={requisitionId} />
    </div>
    {open && <div className="border-t px-5 py-4">{loading ? <p className="text-sm text-slate-500">Loading activity...</p> : message ? <p className="text-sm text-red-600">{message}</p> : activities.length === 0 ? <p className="text-sm text-slate-500">No activity recorded yet.</p> : <div className="space-y-4">{activities.map((activity) => <div key={`${activity.source}-${activity.id}`} className="border-l-2 border-slate-200 pl-4"><p className="text-xs text-slate-500">{formatDate(activity.created_at)}{activity.context ? ` · ${activity.context}` : ""}</p><p className="mt-1 font-semibold text-slate-950">{activity.title || "Activity"}</p><p className="text-sm text-slate-600">{activity.actor?.name || activity.actor?.email || "System"}</p>{activity.description && <p className="mt-1 text-sm text-slate-700">{activity.description}</p>}</div>)}</div>}</div>}
  </section>;
}
