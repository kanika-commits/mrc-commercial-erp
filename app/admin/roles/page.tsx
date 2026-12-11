"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function RolesPage() {
  const [roles, setRoles] = useState<any[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadRoles();
  }, []);

  async function loadRoles() {
    setLoading(true);
    setMessage("");

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        setMessage("Your session expired. Please log in again.");
        setRoles([]);
        return;
      }

      const response = await fetch("/api/admin/roles", {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const result = await response.json();

      if (!response.ok) {
        setMessage(result.error || "Failed to load roles.");
        setRoles([]);
        return;
      }

      setRoles(Array.isArray(result.roles) ? result.roles : []);
    } catch (error: any) {
      setRoles([]);
      setMessage(error?.message || "Failed to load roles.");
    } finally {
      setLoading(false);
    }
  }

  async function mutateRole(id: string, method: "PATCH" | "DELETE", body?: unknown) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return setMessage("Your session expired. Please log in again.");
    setSaving(true); setMessage("");
    try {
      const response = await fetch(`/api/admin/roles/${id}`, { method, headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Role operation failed.");
      setEditing(null); await loadRoles();
    } catch (error: any) { setMessage(error.message || "Role operation failed."); } finally { setSaving(false); }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Roles</h1>
          <p className="text-gray-500">
            Manage ERP roles and system access groups.
          </p>
        </div>

        <Link
          href="/admin/roles/new"
          className="rounded-lg bg-blue-600 px-4 py-2 text-white"
        >
          + New Role
        </Link>
      </div>

      {message && (
        <div className="rounded-lg border bg-red-50 p-4 text-red-700">
          {message}
        </div>
      )}

      <div className="overflow-hidden rounded-lg border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-100">
            <tr>
              <th className="p-3 text-left">Role Name</th>
              <th className="p-3 text-left">Role Code</th>
              <th className="p-3 text-left">System Role</th>
              <th className="p-3 text-left">Status</th>
              <th className="p-3 text-left">Action</th>
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-gray-500">
                  Loading roles...
                </td>
              </tr>
            ) : roles.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-gray-500">
                  No roles found.
                </td>
              </tr>
            ) : (
              roles.map((role) => (
                <tr key={role.id} className="border-t">
                  <td className="p-3 font-medium">{role.role_name}</td>
                  <td className="p-3">{role.role_code}</td>
                  <td className="p-3">{role.is_system_role ? "Yes" : "No"}</td>
                  <td className="p-3">{role.status || "active"}</td>
                    <td className="p-3 space-x-2">
                    <Link
                      href={`/admin/permissions?role_id=${role.id}`}
                      className="rounded border px-3 py-1"
                    >
                      Permissions
                    </Link>
                    {!role.is_system_role && !["platform_owner", "super_admin"].includes(role.role_code) && <>
                      <button type="button" disabled={saving} onClick={() => { setEditing(role.id); setDraftName(role.role_name); }} className="rounded border px-3 py-1">Edit</button>
                      <button type="button" disabled={saving} onClick={() => { if (window.confirm(`Delete ${role.role_name}?`)) void mutateRole(role.id, "DELETE"); }} className="rounded border border-red-200 px-3 py-1 text-red-700">Delete</button>
                    </>}
                    {editing === role.id && <div className="mt-2 flex gap-2"><input value={draftName} onChange={(event) => setDraftName(event.target.value)} className="rounded border px-2 py-1" /><button type="button" disabled={saving || !draftName.trim()} onClick={() => void mutateRole(role.id, "PATCH", { role_name: draftName })} className="rounded bg-blue-600 px-3 py-1 text-white">Save</button><button type="button" onClick={() => setEditing(null)} className="rounded border px-3 py-1">Cancel</button></div>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
