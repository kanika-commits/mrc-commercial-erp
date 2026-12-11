"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { getAccessToken } from "@/components/hr/hrClient";
import { useAccessContext } from "@/components/AccessContext";
import { can } from "@/lib/accessControl";

export default function DeleteWorkOrderButton({ id }: { id: string }) {
  const { access } = useAccessContext();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const allowed = can(access?.permissions || [], "work_orders", "delete");

  async function handleDelete() {
    const ok = window.confirm(
      "Delete this Work Order? It will be removed from the active register."
    );

    if (!ok) return;

    setDeleting(true);

    const token = await getAccessToken();
    const response = await fetch(`/api/work-orders/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete" }),
    });
    const result = await response.json().catch(() => ({}));

    setDeleting(false);

    if (!response.ok) {
      alert(result.error || "Could not delete Work Order.");
      return;
    }

    router.refresh();
  }

  if (!allowed) return null;

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={deleting}
      className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
      title="Delete Work Order"
    >
      <Trash2 className="h-3.5 w-3.5" />
    </button>
  );
}
