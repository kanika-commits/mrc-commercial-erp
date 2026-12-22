"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getAccessToken, apiFetchWithToken } from "@/components/hr/hrClient";
import RequirePermission from "@/components/RequirePermission";
import OrganizationsTable from "@/app/organizations/OrganizationsTable";

const organizationsCache = new Map<string, { rows: any[]; at: number }>();
const organizationsRequests = new Map<string, Promise<any[]>>();

function sessionCacheKey(token: string) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replaceAll("-", "+").replaceAll("_", "/")));
    return `${window.location.host}:${String(payload.sub || "unknown")}`;
  } catch {
    return `${window.location.host}:unknown`;
  }
}

async function fetchOrganizations() {
  const token = await getAccessToken();
  const key = sessionCacheKey(token);
  const cached = organizationsCache.get(key);
  if (cached && Date.now() - cached.at < 30_000) return cached.rows;
  if (organizationsRequests.has(key)) return organizationsRequests.get(key)!;
  const request = (async () => {
    const data = await apiFetchWithToken("/api/organizations", token);
    const rows = data.organizations || [];
    organizationsCache.set(key, { rows, at: Date.now() });
    return rows;
  })();
  organizationsRequests.set(key, request);
  try { return await request; } finally { organizationsRequests.delete(key); }
}

export default function OrganizationsPage() {
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function loadOrganizations() {
    try {
      setLoading(true);
      setError("");
      const token = await getAccessToken();
      const data = await apiFetchWithToken("/api/organizations", token);
      setRows(data.organizations || []);
    } catch (e: any) {
      setError(e.message || "Failed to load organizations.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const startedAt = Date.now();
      if (process.env.NODE_ENV === "development") console.debug("[dev-orgs] load:start");
      try {
        setLoading(true);
        setError("");
        const data = await fetchOrganizations();
        if (process.env.NODE_ENV === "development") console.debug("[dev-orgs] api:success", { ms: Date.now() - startedAt, count: data.length });
        if (!cancelled) {
          setRows(data);
          setError("");
        }
      } catch (e: any) {
        if (process.env.NODE_ENV === "development") console.warn("[dev-orgs] load:failure", { ms: Date.now() - startedAt, message: e?.message || "unknown" });
        if (!cancelled) setError(e.message || "Failed to load organizations.");
      } finally {
        if (process.env.NODE_ENV === "development") console.debug("[dev-orgs] load:finished", { ms: Date.now() - startedAt });
        if (!cancelled) setLoading(false);
      }
    };
    const reloadWhenVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    void load();
    window.addEventListener("focus", reloadWhenVisible);
    document.addEventListener("visibilitychange", reloadWhenVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", reloadWhenVisible);
      document.removeEventListener("visibilitychange", reloadWhenVisible);
    };
  }, []);
  if (error) return <div className="rounded-lg border bg-red-50 p-4 text-red-700"><p>{error}</p><button type="button" onClick={() => void loadOrganizations()} className="mt-3 rounded border border-red-300 px-3 py-1 text-sm font-semibold">Retry</button></div>;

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

      {loading ? <div className="rounded-lg border bg-white p-6 text-gray-500">Checking access and loading organizations...</div> : <OrganizationsTable organizations={rows} />}
    </div>
  );
}
