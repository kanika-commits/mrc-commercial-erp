"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAccessContext } from "@/components/AccessContext";
import { apiFetch } from "@/components/hr/hrClient";
import { shouldHydrateStorageDraft, storageDraftFromConfig } from "@/lib/organizationStorageDraft";

type Organization = { id: string; name: string; storage: any };
type IntegrationReadiness = { oauthConfigured: boolean; vaultEnabled: boolean; serverCredentialsConfigured: boolean; integrationAvailable: boolean };
const destinations = ["work_orders", "invoices", "ra_bills", "debit_notes", "contractor_docs"] as const;
const plannedFolders = [
  "Work Order Files/{work-order-folder-name}/RA Bills/{ra-bill-number}",
  "Invoices/{invoice-number}",
  "Debit Notes/{debit-note-number}",
  "Work Order Files/{work-order-folder-name}/Contractor Docs/{vendor-or-contractor-id}",
];

export default function OrganizationStoragePage() {
  const { access, loading: accessLoading } = useAccessContext();
  const allowed = access?.roleCodes?.includes("platform_owner") === true;
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState("");
  const [mode, setMode] = useState("google_drive");
  const [existingRoot, setExistingRoot] = useState(false);
  const [rootId, setRootId] = useState("");
  const [rootName, setRootName] = useState("");
  const [existingDestinations, setExistingDestinations] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [readiness, setReadiness] = useState<IntegrationReadiness | null>(null);
  const [invitations, setInvitations] = useState<any[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const draftOrganizationId = useRef("");
  const draftDirty = useRef(false);
  const integrationAvailable = readiness?.integrationAvailable === true;
  const selected = useMemo(() => organizations.find((item) => item.id === organizationId), [organizations, organizationId]);

  async function load() {
    const data = await apiFetch("/api/admin/organization-storage");
    const next = data.organizations || [];
    setReadiness(data.readiness || null);
    setOrganizations(next);
    const nextOrganizationId = organizationId || next[0]?.id || "";
    if (!organizationId && next[0]) setOrganizationId(nextOrganizationId);
    if (nextOrganizationId) {
      try { const invitationData = await apiFetch(`/api/admin/organization-storage/invitations?organization_id=${encodeURIComponent(nextOrganizationId)}`); setInvitations(invitationData.invitations || []); } catch { setInvitations([]); }
    }
  }
  useEffect(() => { if (!accessLoading && allowed) void load().catch((error) => setMessage(error.message)); }, [accessLoading, allowed]);
  useEffect(() => {
    if (!selected || !shouldHydrateStorageDraft(selected.id, draftOrganizationId.current, draftDirty.current)) return;
    const nextDraft = storageDraftFromConfig(selected.id, selected.storage);
    draftOrganizationId.current = selected.id;
    draftDirty.current = false;
    setMode(nextDraft.mode);
    setRootId(nextDraft.rootId);
    setRootName(nextDraft.rootName);
    setExistingDestinations(nextDraft.workOrdersParentId ? { work_orders: nextDraft.workOrdersParentId } : {});
    setExistingRoot(nextDraft.existingRoot);
  }, [selected]);

  function markDraft(next: () => void) {
    draftOrganizationId.current = organizationId;
    draftDirty.current = true;
    next();
  }

  function selectOrganization(nextOrganizationId: string) {
    draftDirty.current = false;
    draftOrganizationId.current = nextOrganizationId;
    setOrganizationId(nextOrganizationId);
  }

  async function save() {
    setBusy(true); setMessage("");
    try {
      await apiFetch("/api/admin/organization-storage", { method: "PUT", body: JSON.stringify({ organization_id: organizationId, provider: mode, existing_root: mode === "google_drive" && existingRoot, drive_root_id: existingRoot ? rootId : undefined, drive_destination_ids: existingRoot ? { work_orders: existingDestinations.work_orders, __existing_root_name: rootName } : undefined }) });
      draftDirty.current = false;
      setMessage("Saved as pending. Provider verification is still required before any Drive route can use it."); await load();
    } catch (error: any) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function startOAuth() {
    setBusy(true); setMessage("");
    try { const result = await apiFetch("/api/admin/organization-storage/oauth/start", { method: "POST", body: JSON.stringify({ organization_id: organizationId }) }); if (result.authorizationUrl) window.location.assign(result.authorizationUrl); else setMessage("OAuth start did not return a consent URL; configuration remains pending."); } catch (error: any) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function revoke() {
    setBusy(true); setMessage("");
    try { await apiFetch(`/api/admin/organization-storage?organization_id=${organizationId}`, { method: "DELETE", body: JSON.stringify({ organization_id: organizationId }) }); setMessage("Connection revoked; no automatic fallback was selected."); await load(); } catch (error: any) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function invite(emailOverride = inviteEmail) {
    setBusy(true); setMessage("");
    try { await apiFetch("/api/admin/organization-storage/invitations", { method: "POST", body: JSON.stringify({ organization_id: organizationId, email: emailOverride }) }); setInviteEmail(""); setMessage("Invitation sent. The recipient must sign in to Google themselves."); await load(); } catch (error: any) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function revokeInvitation(id: string) {
    setBusy(true); setMessage("");
    try { await apiFetch("/api/admin/organization-storage/invitations", { method: "DELETE", body: JSON.stringify({ organization_id: organizationId, invitation_id: id }) }); await load(); } catch (error: any) { setMessage(error.message); } finally { setBusy(false); }
  }
  if (accessLoading) return <div className="p-8 text-sm text-slate-500">Loading Drive settings...</div>;
  if (!allowed) return <div className="rounded-lg border bg-white p-6 text-sm text-slate-600"><h1 className="text-xl font-semibold">Access Denied</h1><p className="mt-2">Only Platform Owner can manage organization Drive connections.</p></div>;
  return <section className="max-w-4xl space-y-6 p-8">
    <header><p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Platform Owner</p><h1 className="mt-1 text-3xl font-bold text-slate-950">Organization Drive</h1><p className="mt-1 text-sm text-slate-500">Choose one explicit storage mode per organization. A failed Google connection never silently switches modes.</p>{!integrationAvailable ? <div role="status" className="mt-4 rounded border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"><p className="font-semibold">Drive integration is not ready for consent.</p><p className="mt-1">{readiness ? `Global prerequisites: OAuth ${readiness.oauthConfigured ? "configured" : "not configured"}; credential vault ${readiness.vaultEnabled ? "enabled" : "disabled"}; server connection ${readiness.serverCredentialsConfigured ? "configured" : "not configured"}.` : "Global integration readiness is still loading."} Organization setup remains separate: an organization can be not configured until its own account completes consent and verification.</p></div> : <div role="status" className="mt-4 rounded border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"><p className="font-semibold">Google OAuth and the server-side credential vault are configured.</p><p className="mt-1">Each selected organization still requires its own consent, root verification, and successful provider setup before it becomes configured.</p></div>}</header>
    {message && <div role="status" className="rounded border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">{message}</div>}
    <div className="rounded-xl border bg-white p-6 shadow-sm space-y-5">
      <label className="block text-sm font-semibold">Organization<select value={organizationId} onChange={(event) => selectOrganization(event.target.value)} className="mt-1 h-10 w-full rounded border px-3"><option value="">Select organization</option>{organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></label>
      <div><p className="text-sm font-semibold">Drive mode</p><div className="mt-2 grid gap-3 md:grid-cols-2"><label className="rounded border p-3"><input type="radio" checked={mode === "google_drive"} onChange={() => markDraft(() => setMode("google_drive"))} /> <span className="ml-2 font-semibold">Organization Google account</span><span className="mt-1 block pl-5 text-xs text-slate-500">Consent must come from an account with access to this organization’s Drive.</span></label><label className="rounded border p-3"><input type="radio" checked={mode === "siteqube_drive"} onChange={() => markDraft(() => setMode("siteqube_drive"))} /> <span className="ml-2 font-semibold">SiteQube-managed Drive</span><span className="mt-1 block pl-5 text-xs text-slate-500">Explicit alternative only; it is not automatic fallback.</span></label></div></div>
      <div className="rounded border border-slate-200 bg-slate-50 p-4 text-sm"><p className="font-semibold">Drive root</p><label className="mt-2 block text-xs"><input type="checkbox" checked={existingRoot} onChange={(event) => markDraft(() => setExistingRoot(event.target.checked))} /> <span className="ml-2 font-semibold">Use existing Google Drive root</span></label>{existingRoot && mode === "google_drive" && <div className="mt-3 grid gap-3 md:grid-cols-2"><label>Shared Drive root folder ID<input value={rootId} onChange={(event) => markDraft(() => setRootId(event.target.value))} className="mt-1 h-10 w-full rounded border px-3 font-mono text-xs" /></label><label>Exact root folder name<input value={rootName} onChange={(event) => markDraft(() => setRootName(event.target.value))} className="mt-1 h-10 w-full rounded border px-3" /></label><label>Work Order Files parent folder ID<input value={existingDestinations.work_orders || ""} onChange={(event) => markDraft(() => setExistingDestinations({ work_orders: event.target.value }))} className="mt-1 h-10 w-full rounded border px-3 font-mono text-xs" /></label></div>}<p className="mt-2 text-xs text-slate-500">SiteQube verifies only these explicit folders. Each new Work Order receives its own Contractor Docs, Debit Notes, Invoices and RA Bills folders beneath its Work Order folder.</p>{selected?.storage?.driveRootId && <p className="mt-2 text-xs text-slate-600">Verified root recorded: <span className="font-mono">{selected.storage.driveRootId}</span></p>}</div>
      <div className="rounded border border-slate-200 bg-slate-50 p-4"><p className="text-sm font-semibold">Planned organization folder structure</p><p className="mt-1 text-xs text-slate-500">Folders are created only after OAuth, root verification, and vault setup succeed.</p><ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600">{plannedFolders.map((folder) => <li key={folder}>{folder}</li>)}</ul></div>
      <div className="rounded border border-slate-200 bg-slate-50 p-4"><p className="text-sm font-semibold">Invite the authorized Drive connection owner</p><p className="mt-1 text-xs text-slate-500">The recipient signs in to Google on their own device. SiteQube never receives or asks for their Google password.</p><div className="mt-3 flex gap-2"><input value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="authorized@example.com" type="email" className="h-10 min-w-0 flex-1 rounded border px-3 text-sm" /><button type="button" disabled={busy || !organizationId || !integrationAvailable} onClick={() => void invite()} className="rounded bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Send invitation</button></div>{invitations.length > 0 && <ul className="mt-4 space-y-2">{invitations.map((invitation) => <li key={invitation.id} className="flex items-center justify-between gap-3 rounded border bg-white p-3 text-sm"><span><span className="font-medium">{invitation.invitedEmail}</span><span className="ml-2 text-xs text-slate-500">{invitation.status} · expires {new Date(invitation.expiresAt).toLocaleString()}</span></span>{(invitation.status === "pending" || invitation.status === "expired") && <div className="flex gap-2">{invitation.status === "pending" && <button type="button" disabled={busy} onClick={() => void revokeInvitation(invitation.id)} className="text-xs font-semibold text-red-700">Revoke</button>}<button type="button" disabled={busy} onClick={() => void invite(invitation.invitedEmail)} className="text-xs font-semibold text-slate-700">Resend</button></div>}</li>)}</ul>}</div>
      <div className="flex flex-wrap gap-3"><button type="button" disabled={!integrationAvailable || busy || !organizationId} onClick={() => void save()} className="rounded bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save pending configuration</button>{mode === "google_drive" && <button type="button" disabled={!integrationAvailable || busy || !organizationId} onClick={() => void startOAuth()} className="rounded border px-4 py-2 text-sm font-semibold disabled:opacity-50">Start Google consent</button>}<button type="button" disabled={!integrationAvailable || busy || !organizationId || !selected?.storage?.configured} onClick={() => void revoke()} className="rounded border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">Revoke connection</button></div>
      <p className="text-xs text-slate-500">Current status: <span className="font-semibold">{selected?.storage?.verificationStatus || "not configured"}</span>. Only a real provider verification may change this to verified.</p>
    </div>
  </section>;
}
