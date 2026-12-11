"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getAccessToken, apiFetchWithToken } from "@/components/hr/hrClient";
import RequirePermission from "@/components/RequirePermission";
import OrganizationsTable from "@/app/organizations/OrganizationsTable";

export default function OrganizationsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState("");
  useEffect(() => { void (async () => { try { const token = await getAccessToken(); const data = await apiFetchWithToken("/api/organizations", token); setRows(data.organizations || []); } catch (e: any) { setError(e.message || "Failed to load organizations."); } })(); }, []);
  if (error) return <div className="rounded-lg border bg-red-50 p-4 text-red-700">{error}</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Organizations</h1>
          <p className="text-gray-500">
            Manage SiteQube customer organizations.
          </p>
        </div>

        <RequirePermission moduleCode="organizations" actionCode="add" fallback={null}>
          <Link
            href="/organizations/new"
            className="rounded-lg bg-blue-600 px-4 py-2 text-white"
          >
            + New Organization
          </Link>
        </RequirePermission>
      </div>

      <OrganizationsTable organizations={rows} />
    </div>
  );
}
