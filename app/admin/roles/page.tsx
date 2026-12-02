"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import AlertMessage from "@/components/AlertMessage";

export default function RolesPage() {
  const [roles, setRoles] = useState<any[]>([]);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">("error");
  const [loading, setLoading] = useState(true);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [roleNameDraft, setRoleNameDraft] = useState("");
  const [savingRoleName, setSavingRoleName] = useState(false);
  const [deleteRole, setDeleteRole] = useState<any | null>(null);
  const [deletingRole, setDeletingRole] = useState(false);

  useEffect(() => {
    loadRoles();
  }, []);

  async function loadRoles() {
    setLoading(true);
    setMessage("");
    setMessageType("error");

    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      setMessage("Your session expired. Please log in again.");
      setMessageType("error");
      setRoles([]);
      setLoading(false);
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
      setMessageType("error");
      setRoles([]);
      setLoading(false);
      return;
    }

    setRoles(result.roles || []);
    setMessageType("error");
    setLoading(false);
  }

  function beginRoleNameEdit(role: any) {
    setEditingRoleId(role.id);
    setRoleNameDraft(role.role_name || "");
    setMessage("");
  }

  async function saveRoleName(roleId: string) {
    const nextName = roleNameDraft.trim();
    if (!nextName) {
      setMessage("Role display name is required.");
      setMessageType("error");
      return;
    }

    setSavingRoleName(true);
    setMessage("");
    setMessageType("error");
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Your session expired. Please log in again.");

      const response = await fetch(`/api/admin/roles/${roleId}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ role_name: nextName }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Failed to update role display name.");

      setRoles((current) => current.map((role) => role.id === roleId ? { ...role, ...result.role } : role));
      setEditingRoleId(null);
      setMessage("Role display name updated. Its canonical role code and permissions were unchanged.");
      setMessageType("success");
    } catch (error: any) {
      setMessage(error.message || "Failed to update role display name.");
      setMessageType("error");
    } finally {
      setSavingRoleName(false);
    }
  }

  async function confirmDeleteRole() {
    if (!deleteRole) return;

    setDeletingRole(true);
    setMessage("");
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Your session expired. Please log in again.");

      const response = await fetch(`/api/admin/roles/${deleteRole.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const result = await response.json();
      if (!response.ok) {
        if (Array.isArray(result.assigned_users) && result.assigned_users.length > 0) {
          const users = result.assigned_users
            .map((user: any) => `${user.full_name || "Unnamed user"} (${user.email || user.id})`)
            .join(", ");
          throw new Error(`${result.error || "Role deletion blocked."} Assigned users: ${users}.`);
        }
        throw new Error(result.error || "Failed to delete role.");
      }

      setRoles((current) => current.filter((role) => role.id !== deleteRole.id));
      setDeleteRole(null);
      setMessage(`Role ${deleteRole.role_name} deleted successfully.`);
      setMessageType("success");
    } catch (error: any) {
      setMessage(error.message || "Failed to delete role.");
      setMessageType("error");
      setDeleteRole(null);
    } finally {
      setDeletingRole(false);
    }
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

      <AlertMessage type={messageType} message={message} onClose={() => setMessage("")} />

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
                  <td className="p-3 font-medium">
                    {editingRoleId === role.id ? (
                      <div className="flex min-w-[240px] items-center gap-2">
                        <input
                          value={roleNameDraft}
                          onChange={(event) => setRoleNameDraft(event.target.value)}
                          aria-label={`Display name for ${role.role_code}`}
                          className="w-full rounded border px-2 py-1 font-normal"
                          disabled={savingRoleName}
                        />
                        <button type="button" onClick={() => saveRoleName(role.id)} disabled={savingRoleName} className="rounded bg-blue-600 px-2 py-1 text-xs text-white disabled:opacity-50">Save</button>
                        <button type="button" onClick={() => setEditingRoleId(null)} disabled={savingRoleName} className="rounded border px-2 py-1 text-xs">Cancel</button>
                      </div>
                    ) : role.role_name}
                  </td>
                  <td className="p-3">{role.role_code}</td>
                  <td className="p-3">{role.is_system_role ? "Yes" : "No"}</td>
                  <td className="p-3">{role.status || "active"}</td>
                  <td className="p-3">
                    <button type="button" onClick={() => beginRoleNameEdit(role)} className="mr-2 rounded border px-3 py-1">
                      Edit name
                    </button>
                    <Link
                      href={`/admin/permissions?role_id=${role.id}`}
                      className="rounded border px-3 py-1"
                    >
                      Permissions
                    </Link>
                    {role.is_system_role || ["platform_owner", "super_admin"].includes(role.role_code) ? (
                      <span className="ml-2 text-xs text-slate-500">Protected</span>
                    ) : (
                      <button type="button" onClick={() => setDeleteRole(role)} className="ml-2 rounded border border-red-200 px-3 py-1 text-red-700 hover:bg-red-50">
                        Delete
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {deleteRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-xl font-bold text-slate-950">Delete role?</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Delete <span className="font-semibold text-slate-950">{deleteRole.role_name}</span>? The server will verify that no users are assigned before deleting it.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setDeleteRole(null)} disabled={deletingRole} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60">Cancel</button>
              <button type="button" onClick={confirmDeleteRole} disabled={deletingRole} className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{deletingRole ? "Deleting..." : "Delete role"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
