"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import PlatformShell from "../PlatformShell";

export default function PlatformOrganizationsPage() {
  const [rows, setRows] = useState<any[] | null>(null); const [error, setError] = useState("");
  useEffect(() => { void (async () => { const { data: { session } } = await supabase.auth.getSession(); const response = await fetch("/api/platform/overview", { headers: { Authorization: `Bearer ${session?.access_token || ""}` } }); const value = await response.json(); if (!response.ok) setError(value.error || "Platform Owner access required."); else setRows(value.organizations || []); })(); }, []);
  return <PlatformShell><header className="mb-8"><p className="text-sm font-semibold text-slate-500">SITEQUBE PLATFORM</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Organizations</h1><p className="mt-2 text-slate-500">Read-only organization inventory.</p></header>{error ? <ErrorBox message={error} /> : !rows ? <Loading /> : <div className="divide-y overflow-hidden rounded-xl border bg-white shadow-sm">{rows.map((org) => <Link key={org.id} href={`/platform/organizations/${org.id}`} className="grid gap-2 px-5 py-4 hover:bg-slate-50 md:grid-cols-[2fr_1fr_1fr_1.5fr] md:items-center"><span className="font-semibold">{org.name}</span><span className="text-sm text-slate-500">{org.code || "—"}</span><span className="text-sm capitalize text-slate-600">{org.status || "Active"}</span><span className="text-sm text-slate-500">{org.domainStatus}</span></Link>)}</div>}</PlatformShell>;
}
function Loading() { return <div className="rounded-xl border bg-white p-8 text-sm text-slate-500">Loading organizations...</div>; }
function ErrorBox({ message }: { message: string }) { return <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">{message}</div>; }
