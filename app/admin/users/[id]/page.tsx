"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { sortCompanies } from "@/lib/companyOrdering";
import { useAccessContext } from "@/components/AccessContext";
import { can } from "@/lib/accessControl";
import AlertMessage from "@/components/AlertMessage";
import LinkedEmployeeSelector from "@/components/admin/LinkedEmployeeSelector";
import {
  availableActionsForModule,
  permissionActionLabel,
} from "@/lib/permissionMatrix";
import type { PermissionAction } from "@/lib/permissionMatrix";
import {
  normalPermissionActions,
  prepareVisiblePermissionModules,
  specializedPermissionActions,
} from "@/lib/permissionVisibility";

export default function UserAccessPage() {
  const { access, loading: accessLoading } = useAccessContext();
  const params = useParams();
  const searchParams = useSearchParams();
  const userId = params.id as string;
  const connectionsSectionRef = useRef<HTMLElement | null>(null);
  const loadSequenceRef = useRef(0);

  const [profile, setProfile] = useState<any>(null);
  const [roles, setRoles] = useState<any[]>([]);
  const [organizations, setOrganizations] = useState<any[]>([]);
  const [companies, setCompanies] = useState<any[]>([]);
  const [sites, setSites] = useState<any[]>([]);
  const [modules, setModules] = useState<any[]>([]);
  const [employeeOptions, setEmployeeOptions] = useState<any[]>([]);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const [linkedEmployeeId, setLinkedEmployeeId] = useState("");
  const [connections, setConnections] = useState<any[]>([]);
  const [connectionErrors, setConnectionErrors] = useState<string[]>([]);

  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [selectedOrganizationIds, setSelectedOrganizationIds] = useState<string[]>([]);
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<string[]>([]);
  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);
  const [permissionOrganizationId, setPermissionOrganizationId] = useState("");
  const [targetIsPlatformOwner, setTargetIsPlatformOwner] = useState(false);

  const [permissionMap, setPermissionMap] = useState<Record<string, boolean>>({});
  const [rolePermissions, setRolePermissions] = useState<any[]>([]);

  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [savingEmployeeLink, setSavingEmployeeLink] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [permissionsSaved, setPermissionsSaved] = useState(false);
  const [editFullName, setEditFullName] = useState("");
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showResetPasswordModal, setShowResetPasswordModal] = useState(false);
  const [resetPassword, setResetPassword] = useState("");
  const [resetConfirmPassword, setResetConfirmPassword] = useState("");
  const [resetConfirmationText, setResetConfirmationText] = useState("");
  const [resettingPassword, setResettingPassword] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [effectiveMembershipStatus, setEffectiveMembershipStatus] = useState("no_access");
  const permissions = access?.permissions || [];
  const roleCodes = access?.roleCodes || [];
  const canEditUser =
    roleCodes.includes("platform_owner") ||
    can(permissions, "*", "*") ||
    can(permissions, "users", "edit");
  const canDeleteUser =
    roleCodes.includes("platform_owner") ||
    can(permissions, "*", "*") ||
    can(permissions, "users", "delete");
  const visibleEmployeeOptions = useMemo(
    () => employeeOptions.filter((employee: any) => selectedOrganizationIds.includes(employee.organization_id)),
    [employeeOptions, selectedOrganizationIds],
  );
  useEffect(() => {
    if (linkedEmployeeId && !visibleEmployeeOptions.some((employee: any) => employee.id === linkedEmployeeId)) {
      setLinkedEmployeeId("");
    }
  }, [linkedEmployeeId, visibleEmployeeOptions]);

  useEffect(() => {
    if (accessLoading) return;
    loadData();
  }, [userId, accessLoading]);

  useEffect(() => {
    if (loading || searchParams.get("focus") !== "connections") return;

    const deletionMessage = searchParams.get("deletion_message");
    if (searchParams.get("deletion") === "blocked" && deletionMessage) {
      setMessage(deletionMessage);
    }

    connectionsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [loading, connections.length, searchParams]);

  const requestedReturnTo = searchParams.get("return_to") || "";
  const returnTo = requestedReturnTo.startsWith("/admin/users")
    ? requestedReturnTo
    : "/admin/users";

  function key(moduleCode: string, actionCode: string) {
    return `${moduleCode}.${actionCode}`;
  }

  async function loadData(permissionOrganizationOverride?: string) {
    const sequence = ++loadSequenceRef.current;
    try {
      setLoading(true);
      setMessage("");

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error("Your session expired. Please log in again.");
      }

      const response = await fetch(`/api/admin/users/${userId}`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const result = await response.json();

      if (!response.ok) {
        setNotFound(response.status === 404);
        throw new Error(result.error || "Failed to load user access.");
      }

      if (!result.profile) {
        throw new Error("User profile was not found.");
      }

      setNotFound(false);
      if (sequence !== loadSequenceRef.current) return;

      const allRoles = result.roles || [];
      const platformOwnerRole = allRoles.find(
        (role: any) => role.role_code === "platform_owner"
      );
      const roleIds = (result.userRoles || []).map((item: any) => item.role_id);
      const platformOwnerRoleId = platformOwnerRole?.id;
      const hasPlatformOwnerRole =
        Boolean(platformOwnerRoleId) && roleIds.includes(platformOwnerRoleId);
      const selectedPermissionOrganizationId = permissionOrganizationOverride || permissionOrganizationId || (result.targetOrganizationIds || [])[0] || "";
      const userPermissionData = (result.organizationUserPermissions || []).filter((item: any) => item.organization_id === selectedPermissionOrganizationId);

      setPermissionsSaved(userPermissionData.length > 0);

      const initialPermissions: Record<string, boolean> = {};

      userPermissionData.forEach((item: any) => {
        initialPermissions[key(item.module_code, item.action_code)] = item.allowed === true;
      });

      setProfile(result.profile);
      setEffectiveMembershipStatus(result.effectiveStatus || "no_access");
      setEditFullName(result.profile.full_name || "");
      setRoles(allRoles.filter((role: any) => role.role_code !== "platform_owner"));
      setTargetIsPlatformOwner(hasPlatformOwnerRole);
      setOrganizations(result.organizations || []);
      setCompanies(sortCompanies(result.companies || []));
      setSites(result.sites || []);
      setRolePermissions(result.rolePermissions || []);
      setModules(prepareVisiblePermissionModules(result.modules || []));
      setEmployeeOptions(result.employeeOptions || []);
      setLinkedEmployeeId(result.linkedEmployee?.id || "");
      setConnections(result.connections || []);
      setConnectionErrors(result.connectionErrors || []);

      setSelectedRoleIds(
        platformOwnerRoleId
          ? roleIds.filter((roleId: string) => roleId !== platformOwnerRoleId)
          : roleIds
      );

      setSelectedOrganizationIds(
        Array.from(new Set((result.targetOrganizationIds || result.accessRows || []).map((x: any) => typeof x === "string" ? x : x.organization_id).filter(Boolean)))
      );
      setPermissionOrganizationId(selectedPermissionOrganizationId);

      setSelectedCompanyIds(
        Array.from(new Set((result.accessRows || []).map((x: any) => x.company_id).filter(Boolean)))
      );

      setSelectedSiteIds(
        Array.from(new Set((result.accessRows || []).map((x: any) => x.site_id).filter(Boolean)))
      );
      const loadedOrganizationIds = Array.from(new Set((result.targetOrganizationIds || result.accessRows || []).map((x: any) => typeof x === "string" ? x : x.organization_id).filter(Boolean)));
      setEmployeeOptions((result.employeeOptions || []).filter((employee: any) => loadedOrganizationIds.includes(employee.organization_id)));

      setPermissionMap(initialPermissions);
    } catch (error: any) {
      if (sequence === loadSequenceRef.current) {
        setMessage(error.message || "Failed to load user access.");
      }
    } finally {
      if (sequence === loadSequenceRef.current) {
        setLoading(false);
      }
    }
  }

  const filteredCompanies = useMemo(() => {
    return companies.filter((company) =>
      selectedOrganizationIds.includes(company.organization_id)
    );
  }, [companies, selectedOrganizationIds]);

  const filteredSites = useMemo(() => {
    return sites.filter((site) =>
      selectedOrganizationIds.includes(site.organization_id) &&
      selectedCompanyIds.includes(site.company_id)
    );
  }, [sites, selectedCompanyIds, selectedOrganizationIds]);

  const unassignedSites = useMemo(() => {
    if (selectedCompanyIds.length === 0) return [];

    return sites.filter((site) => !site.company_id && selectedOrganizationIds.includes(site.organization_id));
  }, [sites, selectedCompanyIds, selectedOrganizationIds]);

  const visibleRoles = useMemo(() => roles, [roles]);

  const roleGroups = useMemo(
    () => organizations.filter((organization) => selectedOrganizationIds.includes(organization.id)).map((organization) => ({
      organization,
      roles: visibleRoles,
    })),
    [organizations, selectedOrganizationIds, visibleRoles],
  );

  const groupedModules = useMemo(() => {
    return modules.reduce<Record<string, any[]>>((acc, item) => {
      if (!acc[item.module_group]) acc[item.module_group] = [];
      acc[item.module_group].push(item);
      return acc;
    }, {});
  }, [modules]);

  const inheritedPermissionMap = useMemo(() => {
    const next: Record<string, boolean> = {};

    rolePermissions.forEach((permission) => {
      if (
        permission.allowed === true &&
        selectedRoleIds.includes(permission.role_id)
      ) {
        next[key(permission.module_code, permission.action_code)] = true;
      }
    });

    return next;
  }, [rolePermissions, selectedRoleIds]);

  function toggleRole(roleId: string) {
    setSelectedRoleIds((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId]
    );
  }

  function toggleOrganization(orgId: string) {
    setSelectedOrganizationIds((prev) => {
      const exists = prev.includes(orgId);
      const next = exists ? prev.filter((id) => id !== orgId) : [...prev, orgId];

      if (exists) {
        setSelectedRoleIds((rolePrev) => rolePrev.filter((roleId) => roles.find((role) => role.id === roleId)?.organization_id !== orgId));
        const removedCompanyIds = companies
          .filter((company) => company.organization_id === orgId)
          .map((company) => company.id);

        setSelectedCompanyIds((companyPrev) =>
          companyPrev.filter((companyId) => !removedCompanyIds.includes(companyId))
        );

        setSelectedSiteIds((sitePrev) =>
          sitePrev.filter((siteId) => {
            const site = sites.find((s) => s.id === siteId);
            return site && site.organization_id !== orgId && !removedCompanyIds.includes(site.company_id);
          })
        );
      }

      return next;
    });
  }

  function toggleCompany(companyId: string) {
    setSelectedCompanyIds((prev) => {
      const exists = prev.includes(companyId);
      const next = exists ? prev.filter((id) => id !== companyId) : [...prev, companyId];

      if (exists) {
        const removedSiteIds = sites
          .filter((site) => site.company_id === companyId)
          .map((site) => site.id);

        setSelectedSiteIds((sitePrev) =>
          sitePrev.filter((siteId) => !removedSiteIds.includes(siteId))
        );
      }

      return next;
    });
  }

  function toggleSite(siteId: string) {
    setSelectedSiteIds((prev) =>
      prev.includes(siteId) ? prev.filter((id) => id !== siteId) : [...prev, siteId]
    );
  }

  const visibleSiteIds = useMemo(
    () =>
      Array.from(
        new Set(
          [...filteredSites, ...unassignedSites].map((site) => site.id).filter(Boolean)
        )
      ),
    [filteredSites, unassignedSites]
  );

  function selectVisibleSites() {
    setSelectedSiteIds((prev) => Array.from(new Set([...prev, ...visibleSiteIds])));
  }

  function clearVisibleSites() {
    setSelectedSiteIds((prev) => prev.filter((siteId) => !visibleSiteIds.includes(siteId)));
  }

  function isAllowed(moduleCode: string, actionCode: string) {
    const permissionKey = key(moduleCode, actionCode);
    return permissionMap[permissionKey] === true || inheritedPermissionMap[permissionKey] === true;
  }

  function isDirectOverride(moduleCode: string, actionCode: string) {
    return permissionMap[key(moduleCode, actionCode)] === true;
  }

  function isInherited(moduleCode: string, actionCode: string) {
    return inheritedPermissionMap[key(moduleCode, actionCode)] === true;
  }

  function permissionModuleCode(module: any) {
    return module.permission_module_code || module.module_code;
  }

  function availableActionsForDisplayModule(module: any): PermissionAction[] {
    if (module.display_only && !module.permission_module_code) return [];
    if (Array.isArray(module.visible_actions)) return module.visible_actions as PermissionAction[];
    return availableActionsForModule(permissionModuleCode(module));
  }

  function visibleModuleCodesForSave() {
    return Array.from(
      new Set(
        modules
          .map((module) =>
            module.display_only && !module.permission_module_code
              ? null
              : permissionModuleCode(module)
          )
          .filter(Boolean)
      )
    );
  }

  function visiblePermissionKeysForSave() {
    return Array.from(
      new Set(
        modules.flatMap((module) => {
          if (module.display_only && !module.permission_module_code) return [];
          const moduleCode = permissionModuleCode(module);
          return availableActionsForDisplayModule(module).map(
            (action: string) => `${moduleCode}.${action}`
          );
        })
      )
    );
  }

  function setPermission(moduleCode: string, actionCode: string, allowed: boolean) {
    setPermissionMap((prev) => {
      const next = { ...prev };
      const permissionKey = key(moduleCode, actionCode);

      if (allowed && !inheritedPermissionMap[permissionKey]) {
        next[permissionKey] = true;
      } else {
        delete next[permissionKey];
      }

      return next;
    });
  }

  function setRow(module: any, allowed: boolean) {
    setPermissionMap((prev) => {
      const next = { ...prev };
      const moduleCode = permissionModuleCode(module);
      availableActionsForDisplayModule(module).forEach((action) => {
        const permissionKey = key(moduleCode, action);
        if (allowed && !inheritedPermissionMap[permissionKey]) {
          next[permissionKey] = true;
        } else {
          delete next[permissionKey];
        }
      });
      return next;
    });
  }

  function setGroup(groupName: string, allowed: boolean) {
    setPermissionMap((prev) => {
      const next = { ...prev };
      (groupedModules[groupName] || []).forEach((module) => {
        const moduleCode = permissionModuleCode(module);
        availableActionsForDisplayModule(module).forEach((action) => {
          const permissionKey = key(moduleCode, action);
          if (allowed && !inheritedPermissionMap[permissionKey]) {
            next[permissionKey] = true;
          } else {
            delete next[permissionKey];
          }
        });
      });
      return next;
    });
  }

  function setAll(allowed: boolean) {
    setPermissionMap((prev) => {
      const next = { ...prev };
      modules.forEach((module) => {
        const moduleCode = permissionModuleCode(module);
        availableActionsForDisplayModule(module).forEach((action) => {
          const permissionKey = key(moduleCode, action);
          if (allowed && !inheritedPermissionMap[permissionKey]) {
            next[permissionKey] = true;
          } else {
            delete next[permissionKey];
          }
        });
      });
      return next;
    });
  }

  function rowChecked(module: any) {
    const availableActions = availableActionsForDisplayModule(module);
    if (availableActions.length === 0) return false;
    const moduleCode = permissionModuleCode(module);
    return availableActions.every((action) =>
      isAllowed(moduleCode, action)
    );
  }

  async function saveAccess() {
    try {
      setSaving(true);
      setMessage("");

      if (selectedRoleIds.length === 0) {
        setMessage("Select at least one role.");
        return;
      }

      if (selectedOrganizationIds.length === 0) {
        setMessage("Select at least one organization.");
        return;
      }
      if (selectedOrganizationIds.length !== 1 || permissionOrganizationId !== selectedOrganizationIds[0]) {
        setMessage("Select exactly one organization before editing direct permissions.");
        return;
      }

      const permissionRows: any[] = [];

      modules.forEach((module) => {
        const moduleCode = permissionModuleCode(module);
        availableActionsForDisplayModule(module).forEach((action) => {
          if (
            isDirectOverride(moduleCode, action) &&
            !isInherited(moduleCode, action)
          ) {
            permissionRows.push({
              user_id: userId,
              module_code: moduleCode,
              action_code: action,
              allowed: true,
            });
          }
        });
      });

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error("Your session expired. Please log in again.");
      }

      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          role_ids: selectedRoleIds,
          organization_ids: selectedOrganizationIds,
          company_ids: selectedCompanyIds,
          site_ids: selectedSiteIds,
          visible_module_codes: visibleModuleCodesForSave(),
          visible_permission_keys: visiblePermissionKeysForSave(),
          selected_organization_id: permissionOrganizationId,
          organization_user_permissions: permissionRows,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Failed to save user access.");
      }

      await loadData();
      setPermissionsSaved(true);
      setMessage(
        `User access saved successfully. ${result.permissions_saved || 0} explicit user permission overrides saved.`
      );
    } catch (error: any) {
      setMessage(error.message || "Failed to save user access.");
    } finally {
      setSaving(false);
    }
  }

  async function saveUserName() {
    try {
      setSavingName(true);
      setMessage("");

      const fullName = editFullName.trim();

      if (!fullName) {
        setMessage("User name is required.");
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error("Your session expired. Please log in again.");
      }

      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          full_name: fullName,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Failed to update user name.");
      }

      setProfile((current: any) => ({
        ...(current || {}),
        full_name: result.full_name || fullName,
      }));
      setEditFullName(result.full_name || fullName);
      setMessage("User name updated successfully.");
    } catch (error: any) {
      setMessage(error.message || "Failed to update user name.");
    } finally {
      setSavingName(false);
    }
  }

  async function saveEmployeeLink() {
    try {
      setSavingEmployeeLink(true);
      setMessage("");

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error("Your session expired. Please log in again.");
      }

      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          linked_employee_id: linkedEmployeeId || null,
          selected_organization_id: selectedOrganizationIds.length === 1 ? selectedOrganizationIds[0] : null,
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Failed to save linked employee.");
      }

      await loadData();
      setMessage(linkedEmployeeId ? "Linked employee saved successfully." : "Employee link removed successfully.");
    } catch (error: any) {
      setMessage(error.message || "Failed to save linked employee.");
    } finally {
      setSavingEmployeeLink(false);
    }
  }

  async function changeUserAccess() {
    try {
      setDeleting(true);
      setMessage("");

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error("Your session expired. Please log in again.");
      }

      const response = await fetch(`/api/admin/users/${userId}`, {
        method: effectiveMembershipStatus === "active" ? "DELETE" : "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Failed to change user access.");
      }

      window.location.href = "/admin/users";
    } catch (error: any) {
      setMessage(error.message || "Failed to delete user.");
    } finally {
      setDeleting(false);
    }
  }

  async function resetUserPassword() {
    try {
      setResettingPassword(true);
      setMessage("");

      if (!resetPassword || !resetConfirmPassword) {
        setMessage("Enter and confirm the new password.");
        return;
      }

      if (resetPassword.length < 8) {
        setMessage("New password must be at least 8 characters.");
        return;
      }

      if (resetPassword !== resetConfirmPassword) {
        setMessage("New password and confirmation do not match.");
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error("Your session expired. Please log in again.");
      }

      const response = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "reset_password",
          new_password: resetPassword,
          confirmation_text: resetConfirmationText,
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Failed to reset password.");
      }

      setResetPassword("");
      setResetConfirmPassword("");
      setResetConfirmationText("");
      setShowResetPasswordModal(false);
      setMessage("Password reset successfully. Share the new password manually.");
    } catch (error: any) {
      setMessage(error.message || "Failed to reset password.");
    } finally {
      setResettingPassword(false);
    }
  }

  if (loading) return <p className="text-gray-500">Loading user access...</p>;

  if (notFound) {
    return (
      <div className="rounded-lg border bg-red-50 p-4 text-red-700">
        User not found.
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="rounded-lg border bg-red-50 p-4 text-red-700">
        {message || "Failed to load user access."}
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-24">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">User Access</h1>
          <p className="text-gray-500">
            Assign roles, scope and exact module permissions for this user.
          </p>
        </div>

        <Link href={returnTo} className="rounded-lg border px-4 py-2">
          Back
        </Link>
      </div>

      <AlertMessage
        type={message.toLowerCase().includes("success") ? "success" : "error"}
        message={message}
        onClose={() => setMessage("")}
        scrollIntoView={searchParams.get("focus") !== "connections"}
      />
{!permissionsSaved && (
  <div className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-800">
    This user has no explicit user permission overrides. Role permissions will apply automatically until you save overrides here.
  </div>
)}
      <section className="rounded-lg border bg-white p-6">
        <h2 className="mb-4 text-xl font-semibold">User Details</h2>

        <div className="grid gap-4 md:grid-cols-3">
          <Info label="Name" value={profile.full_name || "-"} />
          <Info label="Email" value={profile.email || "-"} />
          <Info
            label="Status"
            value={effectiveMembershipStatus === "no_access" ? "No Access" : effectiveMembershipStatus.replace(/^[a-z]/, (value: string) => value.toUpperCase())}
          />
        </div>

        {(canEditUser || canDeleteUser) && (
          <div className="mt-4 flex gap-3">
            {canEditUser && (
              <button
                type="button"
                onClick={() => setShowResetPasswordModal(true)}
                className="rounded border border-blue-200 px-3 py-1 text-blue-700 hover:bg-blue-50"
              >
                Reset Password
              </button>
            )}

            {canDeleteUser && (
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                className="rounded border border-red-200 px-3 py-1 text-red-700 hover:bg-red-50"
              >
                {effectiveMembershipStatus === "active" ? "Deactivate Access" : "Reactivate Access"}
              </button>
            )}
          </div>
        )}
      </section>

      <section ref={connectionsSectionRef} id="user-connections" className="scroll-mt-6 rounded-lg border bg-white p-6">
        <div className="mb-4">
          <h2 className="text-xl font-semibold">Where this user is still connected</h2>
          <p className="mt-1 text-sm text-slate-500">Current and historical assignment references are shown here. Inactive or historical references are preserved and may block deletion.</p>
        </div>
        {searchParams.get("deletion") === "blocked" && (
          <p className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            Deletion was not completed. Review the blocking record below, including its current status, then remove or reassign it through its owning workflow. Linked history is not deleted automatically.
          </p>
        )}
        {connectionErrors.length > 0 && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Some connection sources could not be loaded. Other references are still shown; deletion is disabled until all references can be verified.
            <ul className="mt-2 list-disc pl-5">{connectionErrors.map((error) => <li key={error}>{error}</li>)}</ul>
          </div>
        )}
        {connections.length === 0 ? (
          <p className="text-sm text-slate-500">No assignment or access references found.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-3">Record type</th><th className="p-3">Status</th><th className="p-3">Organization</th><th className="p-3">Company</th><th className="p-3">Site</th><th className="p-3">Deletion</th></tr></thead>
              <tbody className="divide-y">
                {connections.map((connection) => (
                  <tr key={`${connection.record_type}-${connection.id}`}>
                    <td className="p-3 font-medium text-slate-900">{connection.record_type}</td>
                    <td className="p-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${connection.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{connection.status}</span></td>
                    <td className="p-3">{connection.organization_name || "—"}</td>
                    <td className="p-3">{connection.company_name || "—"}</td>
                    <td className="p-3">{connection.site_name || "—"}</td>
                    <td className="p-3 text-xs">{connection.blocking ? <span className="font-semibold text-rose-700">Blocks deletion</span> : <span className="text-slate-500">Retained reference</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {canEditUser && (
        <section className="rounded-lg border bg-white p-6">
          <h2 className="mb-4 text-xl font-semibold">Edit Display Name</h2>
          <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-gray-700">
                Full Name
              </span>
              <input
                value={editFullName}
                onChange={(event) => setEditFullName(event.target.value)}
                className="w-full rounded border px-3 py-2"
                placeholder="Enter user's display name"
              />
            </label>

            <button
              type="button"
              onClick={saveUserName}
              disabled={savingName}
              className="rounded bg-slate-900 px-4 py-2 text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingName ? "Saving..." : "Save Name"}
            </button>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            This updates the ERP display name only. Email and password are unchanged.
          </p>
        </section>
      )}

      {canEditUser && (
        <div className="space-y-3">
          <LinkedEmployeeSelector
            employees={visibleEmployeeOptions}
            value={linkedEmployeeId}
            onChange={setLinkedEmployeeId}
            search={employeeSearch}
            onSearchChange={setEmployeeSearch}
            allowUnlink
            disabled={savingEmployeeLink}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={saveEmployeeLink}
              disabled={savingEmployeeLink}
              className="rounded bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingEmployeeLink ? "Saving..." : "Save Linked Employee"}
            </button>
          </div>
        </div>
      )}

      <section className="rounded-lg border bg-white p-6">
        <h2 className="mb-4 text-xl font-semibold">Roles</h2>

        {targetIsPlatformOwner && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-900">
            Platform Owner
          </div>
        )}

        {selectedOrganizationIds.length === 0 ? <p className="text-gray-500">Select organization first.</p> : roleGroups.map(({ organization, roles: organizationRoles }) => (
          <div key={organization.id} className="mb-4 last:mb-0">
            <h3 className="mb-2 text-sm font-semibold text-slate-700">{organization.name} - {organization.code}</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {organizationRoles.map((role) => (
                <label key={role.id} className="flex items-center gap-2 rounded border p-3">
                  <input type="checkbox" checked={selectedRoleIds.includes(role.id)} onChange={() => toggleRole(role.id)} />
                  <span>{role.role_name}</span>
                </label>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="rounded-lg border bg-white p-6">
        <h2 className="mb-4 text-xl font-semibold">Organization Access</h2>

        <div className="grid gap-3 md:grid-cols-2">
          {organizations.map((org) => (
            <label key={org.id} className="flex items-center gap-2 rounded border p-3">
              <input
                type="checkbox"
                checked={selectedOrganizationIds.includes(org.id)}
                onChange={() => toggleOrganization(org.id)}
              />
              <span>
                {org.name} - {org.code}
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="rounded-lg border bg-white p-6">
        <h2 className="mb-4 text-xl font-semibold">Company Access</h2>

        {selectedOrganizationIds.length === 0 ? (
          <p className="text-gray-500">Select organization first.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {filteredCompanies.map((company) => (
              <label key={company.id} className="flex items-center gap-2 rounded border p-3">
                <input
                  type="checkbox"
                  checked={selectedCompanyIds.includes(company.id)}
                  onChange={() => toggleCompany(company.id)}
                />
                <span>
                  {company.company_name} - {company.company_code || "-"}
                </span>
              </label>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-lg border bg-white p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Site Access</h2>
          {selectedCompanyIds.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={selectVisibleSites}
                disabled={visibleSiteIds.length === 0}
                className="rounded bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                Select All Sites
              </button>
              <button
                type="button"
                onClick={clearVisibleSites}
                disabled={visibleSiteIds.length === 0}
                className="rounded border px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
              >
                Clear All Sites
              </button>
            </div>
          )}
        </div>

        {selectedCompanyIds.length === 0 ? (
          <p className="text-gray-500">Select companies first.</p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-2">
              {filteredSites.map((site) => (
                <label key={site.id} className="flex items-center gap-2 rounded border p-3">
                  <input
                    type="checkbox"
                    checked={selectedSiteIds.includes(site.id)}
                    onChange={() => toggleSite(site.id)}
                  />
                  <span>
                    {site.site_name} - {site.site_code || "-"}
                  </span>
                </label>
              ))}
            </div>

            {unassignedSites.length > 0 && (
              <div>
                <h3 className="mb-3 text-sm font-semibold text-gray-600">
                  Unassigned Sites
                </h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {unassignedSites.map((site) => (
                    <label key={site.id} className="flex items-center gap-2 rounded border p-3">
                      <input
                        type="checkbox"
                        checked={selectedSiteIds.includes(site.id)}
                        onChange={() => toggleSite(site.id)}
                      />
                      <span>
                        {site.site_name} - {site.site_code || "-"}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="rounded-lg border bg-white p-6">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">User Permissions</h2>
            <p className="text-sm text-gray-500">
              Checked permissions are explicit user overrides. Leave empty to inherit role permissions.
            </p>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setAll(true)}
              className="rounded bg-blue-600 px-3 py-2 text-sm text-white"
            >
              Select All
            </button>

            <button
              type="button"
              onClick={() => setAll(false)}
              className="rounded border px-3 py-2 text-sm"
            >
              Clear All
            </button>
          </div>
        </div>
        <p className="mb-4 text-xs text-slate-500">
          Permission source: grey disabled checks are inherited from a role; normal checks are direct user permissions.
        </p>
        <label className="mb-4 block max-w-md text-sm font-medium text-slate-700">
          Organization for direct permissions
          <select value={permissionOrganizationId} onChange={(event) => { const value = event.target.value; setPermissionOrganizationId(value); void loadData(value); }} className="mt-1 w-full rounded border px-3 py-2">
            <option value="">Select one organization</option>
            {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name} - {organization.code}</option>)}
          </select>
          <span className="mt-1 block text-xs font-normal text-slate-500">Direct grants are saved only for this organization. Role permissions remain inherited.</span>
        </label>

        <div className="space-y-8 overflow-x-auto">
          {Object.entries(groupedModules).map(([groupName, items]) => {
            const specializedItems = items.filter((module) => specializedPermissionActions(module).length > 0);
            const normalItems = items.filter((module) => specializedPermissionActions(module).length === 0 && normalPermissionActions(module).length > 0);
            const groupActions = Array.from(
              new Set(normalItems.flatMap((module) => normalPermissionActions(module))),
            ) as PermissionAction[];
            return (
              <div key={groupName}>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-semibold text-gray-700">{groupName}</h3>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setGroup(groupName, true)}
                      className="rounded bg-slate-900 px-3 py-1 text-sm text-white"
                    >
                      Select Group
                    </button>

                    <button
                      type="button"
                      onClick={() => setGroup(groupName, false)}
                      className="rounded border px-3 py-1 text-sm"
                    >
                      Clear Group
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-md border">
                  <table className="w-full min-w-max text-sm">
                    <thead className="bg-gray-100">
                      <tr>
                        <th className="p-2 text-left">Module</th>
                        <th className="p-2 text-center">All</th>
                        {groupActions.map((action) => <th key={action} className="p-2 text-center">{permissionActionLabel(action)}</th>)}
                      </tr>
                    </thead>
                    <tbody>
                      {normalItems.map((module: any) => {
                        const availableActions = normalPermissionActions(module);
                        const effectiveModuleCode = permissionModuleCode(module);
                        return (
                          <tr key={module.id} className="border-t">
                            <td className="p-2 font-medium">
                              {module.module_name}
                              {module.permission_note && <div className="text-xs font-normal text-slate-500">{module.permission_note}</div>}
                            </td>
                            <td className="p-2 text-center">
                              <input type="checkbox" checked={rowChecked(module)} disabled={availableActions.length === 0} onChange={(e) => setRow(module, e.target.checked)} />
                            </td>
                            {groupActions.map((action) => (
                              <td key={action} className="p-2 text-center">
                                {availableActions.includes(action) ? (
                                  <input
                                    type="checkbox"
                                    checked={isAllowed(effectiveModuleCode, action)}
                                    disabled={isInherited(effectiveModuleCode, action) && !isDirectOverride(effectiveModuleCode, action)}
                                    onChange={(e) => setPermission(effectiveModuleCode, action, e.target.checked)}
                                    className={isInherited(effectiveModuleCode, action) && !isDirectOverride(effectiveModuleCode, action) ? "cursor-not-allowed accent-slate-400" : ""}
                                  />
                                ) : <span className="text-slate-300">—</span>}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {specializedItems.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {specializedItems.map((module: any) => {
                      const actions = availableActionsForDisplayModule(module);
                      const effectiveModuleCode = permissionModuleCode(module);
                      return (
                        <div key={module.id} className="rounded-md border bg-slate-50 p-2">
                          <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                            <span className="font-medium">{module.module_name}</span>
                            {module.permission_note && <span className="text-xs text-slate-500">{module.permission_note}</span>}
                          </div>
                          <div className="flex flex-wrap gap-3">
                            {actions.map((action) => (
                              <label key={action} className="flex items-center gap-1.5 text-sm">
                                <input
                                  type="checkbox"
                                  checked={isAllowed(effectiveModuleCode, action)}
                                  disabled={isInherited(effectiveModuleCode, action) && !isDirectOverride(effectiveModuleCode, action)}
                                  onChange={(e) => setPermission(effectiveModuleCode, action, e.target.checked)}
                                  className={isInherited(effectiveModuleCode, action) && !isDirectOverride(effectiveModuleCode, action) ? "cursor-not-allowed accent-slate-400" : ""}
                                />
                                {permissionActionLabel(action)}
                              </label>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="sticky bottom-5 flex justify-end">
        <button
          type="button"
          disabled={saving}
          onClick={saveAccess}
          className="rounded-lg bg-blue-600 px-5 py-3 text-white shadow-lg disabled:opacity-60"
        >
          {saving ? "Saving..." : "Save User Access"}
        </button>
      </div>

      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-xl font-bold text-slate-950">Deactivate User Access</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Deactivate access for{" "}
              <span className="font-semibold text-slate-950">
                {profile.full_name || profile.email || "-"}
              </span>
              ? This preserves the profile and history, and deactivates access
              only in your permitted organization scope.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                disabled={deleting}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={changeUserAccess}
                disabled={deleting}
                className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleting ? "Saving..." : effectiveMembershipStatus === "active" ? "Deactivate Access" : "Reactivate Access"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showResetPasswordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-xl font-bold text-slate-950">Reset Password</h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Set a new password for{" "}
              <span className="font-semibold text-slate-950">
                {profile.full_name || profile.email || "-"}
              </span>
              . The password will not be emailed automatically.
            </p>

            <div className="mt-5 space-y-4">
              <label className="block">
                <span className="text-sm font-semibold text-slate-700">
                  New Password
                </span>
                <input
                  type="password"
                  value={resetPassword}
                  onChange={(event) => setResetPassword(event.target.value)}
                  className="mt-1 w-full rounded-lg border px-3 py-2"
                  autoComplete="new-password"
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700">
                  Confirm Password
                </span>
                <input
                  type="password"
                  value={resetConfirmPassword}
                  onChange={(event) => setResetConfirmPassword(event.target.value)}
                  className="mt-1 w-full rounded-lg border px-3 py-2"
                  autoComplete="new-password"
                />
              </label>

              <label className="block">
                <span className="text-sm font-semibold text-slate-700">
                  Type RESET to confirm
                </span>
                <input
                  type="text"
                  value={resetConfirmationText}
                  onChange={(event) => setResetConfirmationText(event.target.value)}
                  className="mt-1 w-full rounded-lg border px-3 py-2"
                />
              </label>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowResetPasswordModal(false)}
                disabled={resettingPassword}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={resetUserPassword}
                disabled={resettingPassword}
                className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {resettingPassword ? "Resetting..." : "Reset Password"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase text-gray-500">{label}</p>
      <p className="mt-1 font-medium text-gray-900">{value}</p>
    </div>
  );
}
