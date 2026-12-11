"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import AlertMessage from "@/components/AlertMessage";
import { supabase } from "@/lib/supabase";
import { deleteCompanyRequest } from "@/lib/companyDeletion";

type DeleteCompanyButtonProps = {
  companyId: string;
  companyName: string;
  organizationId?: string;
  onDeleted?: () => void;
  redirectTo?: string;
  className?: string;
};

export default function DeleteCompanyButton({
  companyId,
  companyName,
  organizationId,
  onDeleted,
  redirectTo,
  className,
}: DeleteCompanyButtonProps) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmationText, setConfirmationText] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function deleteCompany() {
    const reason = confirmationText.trim();
    if (!reason) {
      setError("Enter a reason or type DELETE to confirm.");
      return;
    }
    try {
      setDeleting(true);
      setConfirming(false);
      setError("");
      setSuccess("");

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        setError("You must be logged in to delete a company.");
        return;
      }

      const scopedOrganizationId = organizationId ?? (
        typeof window === "undefined"
          ? undefined
          : window.location.pathname.match(/^\/organizations\/([^/]+)/)?.[1]
      );
      await deleteCompanyRequest(companyId, session.access_token, reason, fetch, scopedOrganizationId);
      setConfirmationText("");
      setSuccess("Company deleted successfully.");
      onDeleted?.();

      if (redirectTo) {
        router.push(redirectTo);
        router.refresh();
      }
    } catch (deleteError: any) {
      setError(deleteError.message || "Failed to delete company.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-2">
      <AlertMessage
        type="error"
        message={error}
        onClose={() => setError("")}
        scrollIntoView={false}
      />
      <AlertMessage
        type="success"
        message={success}
        onClose={() => setSuccess("")}
        scrollIntoView={false}
      />
      {confirming && !deleting && (
        <div className="space-y-2 rounded border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm text-amber-900">
            Delete <span className="font-semibold">{companyName}</span>? Enter a reason or type DELETE to confirm.
          </p>
          <input
            type="text"
            value={confirmationText}
            onChange={(event) => setConfirmationText(event.target.value)}
            placeholder="DELETE"
            aria-label={`Confirmation for deleting ${companyName}`}
            className="w-full rounded border border-amber-300 bg-white px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <button type="button" onClick={deleteCompany} className="rounded bg-red-600 px-3 py-1 text-sm text-white">
              Confirm delete
            </button>
            <button type="button" onClick={() => { setConfirming(false); setConfirmationText(""); }} className="rounded border px-3 py-1 text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => { setError(""); setSuccess(""); setConfirming(true); }}
        disabled={deleting || confirming}
        className={
          className ||
          "rounded border border-red-200 px-3 py-1 text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
        }
      >
        {deleting ? "Deleting..." : "Delete"}
      </button>
    </div>
  );
}
