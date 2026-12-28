import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { ACCOUNT_INACTIVE_CODE, INACTIVE_ACCOUNT_MESSAGE } from "@/lib/accountStatus";
import { availableActionsForModule } from "@/lib/permissionMatrix";

export type AccountPermission = {
  module_code: string;
  action_code: string;
  allowed: boolean;
};

export type ActiveAccountContext = {
  user: User;
  roleCodes: string[];
  permissions: AccountPermission[];
  organizations: string[];
  companies: string[];
  sites: string[];
  enabledModules: string[];
  isGlobalAccess: boolean;
  /** Server-verified control-plane capability; remains true in a selected tenant context. */
  canAccessControlPlane: boolean;
};

type SupabaseAdminClient = {
  from: (table: string) => any;
};

function organizationRoleSchemaUnavailable(error: any) {
  return error?.code === "42703" || error?.code === "42P01";
}

function optionalOrganizationUserPermissionsTableMissing(error: any) {
  if (!error || error.code === "42703") return false;
  const message = String(error.message || error.details || error.hint || "").toLowerCase();
  if (!message.includes("organization_user_permissions")) return false;
  return (error.code === "42P01" && (message.includes("relation") || message.includes("table")))
    || (error.code === "PGRST205" && (message.includes("table") || message.includes("schema cache")));
}

function normalize(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

function failure(message: string, status: number, code?: string) {
  return {
    response: NextResponse.json({ error: message, code }, { status }),
  } as const;
}

function uniqueValues(values: Array<string | null | undefined>) {
  return Array.from(new Set(values.filter((value): value is string => Boolean(value))));
}

function isBlockedStatus(status: unknown) {
  return ["inactive", "disabled", "deleted"].includes(normalize(status));
}

function isActiveStatus(status: unknown) {
  return normalize(status) === "active";
}

async function loadEnabledModules(admin: SupabaseAdminClient, organizationIds: string[]) {
  if (organizationIds.length === 0) return [];

  const result = await admin
    .from("organization_modules")
    .select("organization_id, module_code")
    .in("organization_id", organizationIds)
    .eq("enabled", true)
    .order("module_code");

  // Phase 1 installations may not have the optional entitlement table yet.
  // Treat that as no enabled modules, never as unrestricted access.
  if (result.error?.code === "42P01") return [];
  if (result.error) throw result.error;

  return uniqueValues((result.data || []).map((row: { module_code?: string | null }) => row.module_code));
}

export type AccountContextOptions = { organizationId?: string | null };

export function inactiveAccountResponse(status = 403) {
  return failure(INACTIVE_ACCOUNT_MESSAGE, status, ACCOUNT_INACTIVE_CODE);
}

export async function loadActiveAccountContext(
  admin: SupabaseAdminClient,
  user: User,
  options: AccountContextOptions = {},
) {
  const organizationId = String(options.organizationId || "").trim() || null;
  let [
    profileResult,
    userRolesResult,
    userPermissionsResult,
    organizationUserPermissionsResult,
    accessRowsResult,
  ] = await Promise.all([
    admin.from("profiles").select("id, email, full_name, status").eq("id", user.id).maybeSingle(),
    organizationId
      ? admin.from("user_roles").select("role_id, organization_id").eq("user_id", user.id)
      : admin.from("user_roles").select("role_id").eq("user_id", user.id),
    // Load legacy overrides for the compatibility decision below. They are
    // applied to a tenant only after an explicit access assignment is proven
    // and the legacy role schema is detected; never use them to establish
    // organization scope.
    admin.from("user_permissions").select("module_code, action_code, allowed").eq("user_id", user.id),
    organizationId
      ? admin.from("organization_user_permissions").select("module_code, action_code, allowed").eq("user_id", user.id).eq("organization_id", organizationId)
      : Promise.resolve({ data: [], error: null }),
    organizationId
      ? admin
        .from("user_access_assignments")
        .select("organization_id, company_id, site_id")
        .eq("user_id", user.id)
        .eq("organization_id", organizationId)
      : admin
        .from("user_access_assignments")
        .select("organization_id, company_id, site_id")
        .eq("user_id", user.id),
  ]);

  if (profileResult.error) throw profileResult.error;
  let legacyRoleSchema = false;
  if (organizationId && organizationRoleSchemaUnavailable(userRolesResult.error)) {
    legacyRoleSchema = true;
    userRolesResult = await admin.from("user_roles").select("role_id").eq("user_id", user.id);
  }
  if (userRolesResult.error) throw userRolesResult.error;
  if (userPermissionsResult.error) throw userPermissionsResult.error;
  if (organizationUserPermissionsResult.error && !optionalOrganizationUserPermissionsTableMissing(organizationUserPermissionsResult.error)) throw organizationUserPermissionsResult.error;
  if (accessRowsResult.error) throw accessRowsResult.error;

  const profile = profileResult.data;

  if (!profile || isBlockedStatus(profile.status) || !isActiveStatus(profile.status)) {
    return inactiveAccountResponse();
  }

  const roleRows = (userRolesResult.data || []) as Array<{ role_id: string | null; organization_id?: string | null }>;
  // Load the role records before deciding tenant ownership. Older tenant
  // provisioning could leave user_roles.organization_id null even though the
  // role itself is organization-owned. That legacy metadata must not make a
  // global role tenant-scoped, so ownership is derived from the role row and
  // the assignment row is accepted only when it matches (or is unscoped with
  // no conflicting organization assignment).
  const roleIds = uniqueValues(roleRows.map((row) => row.role_id));

  if (roleIds.length === 0) {
    return inactiveAccountResponse();
  }

  let rolesResult = organizationId
    ? await admin.from("roles").select("id, role_code, status, organization_id").in("id", roleIds)
    : await admin.from("roles").select("id, role_code, status").in("id", roleIds);

  if (organizationId && organizationRoleSchemaUnavailable(rolesResult.error)) {
    legacyRoleSchema = true;
    rolesResult = await admin.from("roles").select("id, role_code, status").in("id", roleIds);
  }
  if (rolesResult.error) throw rolesResult.error;

  const roles = rolesResult.data || [];

  const roleAssignmentRows = new Map<string, Array<{ organization_id?: string | null }>>();
  for (const row of roleRows) {
    if (!row.role_id) continue;
    const assignments = roleAssignmentRows.get(row.role_id) || [];
    assignments.push(row);
    roleAssignmentRows.set(row.role_id, assignments);
  }
  const isAssignedToOrganization = (roleId: string, targetOrganizationId: string) => {
    const assignments = roleAssignmentRows.get(roleId) || [];
    if (assignments.some((row) => row.organization_id === targetOrganizationId)) return true;
    return assignments.length > 0 && assignments.every((row) => row.organization_id == null);
  };

  const accessRows = accessRowsResult.data || [];
  const hasScopedAssignment = organizationId && accessRows.some((row: { organization_id?: string | null }) => row.organization_id === organizationId);
  const organizationRoles = organizationId
    ? legacyRoleSchema && hasScopedAssignment
      ? roles
      : roles.filter((role: { id: string; organization_id?: string | null }) =>
        role.organization_id === organizationId && isAssignedToOrganization(role.id, organizationId))
    : roles;
  const organizationRoleIds = organizationRoles.map((role: { id: string }) => role.id);
  const globalRoleIds = organizationId
    ? roles
      .filter((role: { id: string; organization_id?: string | null }) => role.organization_id == null)
      .filter((role: { id: string }) => (roleAssignmentRows.get(role.id) || []).every((row) => row.organization_id == null))
      .map((role: { id: string }) => role.id)
    : [];
  let rolePermissionsResult = organizationId && !legacyRoleSchema
    ? await admin
      .from("role_permissions")
      .select("module_code, action_code, allowed, organization_id")
      .in("role_id", organizationRoleIds)
      .eq("organization_id", organizationId)
    : await admin
      .from("role_permissions")
      .select("module_code, action_code, allowed")
      .in("role_id", roleIds);

  if (organizationId && organizationRoleSchemaUnavailable(rolePermissionsResult.error)) {
    legacyRoleSchema = true;
    rolePermissionsResult = await admin
      .from("role_permissions")
      .select("module_code, action_code, allowed")
      .in("role_id", organizationRoleIds);
  }
  if (rolePermissionsResult.error) throw rolePermissionsResult.error;
  const activeGlobalPlatformOwner = organizationId && roles.some(
    (role: { organization_id?: string | null; role_code?: string | null; status?: string | null }) =>
      (!legacyRoleSchema && role.organization_id == null || legacyRoleSchema) && role.role_code === "platform_owner" && isActiveStatus(role.status),
  );

  if (organizationId && globalRoleIds.length > 0 && roles.length < roleIds.length) {
    return inactiveAccountResponse();
  }

  if (organizationRoles.some((role: { status?: string | null }) => isBlockedStatus(role.status))) {
    return inactiveAccountResponse();
  }

  const roleCodes = uniqueValues(
    organizationRoles.map((role: { role_code: string | null }) => role.role_code),
  );
  if (activeGlobalPlatformOwner) roleCodes.push("platform_owner");
  const canAccessControlPlane = roleCodes.includes("platform_owner");
  const isGlobalAccess = !organizationId && canAccessControlPlane;
  const isOrganizationAdmin = roleCodes.includes("super_admin");

  // Employee linking is optional and belongs to the full HR schema. The
  // Phase 1 control plane does not define hr_employees.user_id, so account
  // authentication must not depend on that optional column. HR-specific
  // routes perform their own employee-link checks when that schema exists.

  if (isGlobalAccess) {
    return {
      user,
      roleCodes,
      permissions: [{ module_code: "*", action_code: "*", allowed: true }],
      organizations: [],
      companies: [],
      sites: [],
      enabledModules: [],
      isGlobalAccess: true,
      canAccessControlPlane: true,
    } satisfies ActiveAccountContext;
  }

  const organizations = organizationId
    ? [organizationId]
    : uniqueValues(accessRows.map((row: { organization_id: string | null }) => row.organization_id));
  const companies = uniqueValues(
    accessRows.map((row: { company_id: string | null }) => row.company_id),
  );
  const sites = uniqueValues(accessRows.map((row: { site_id: string | null }) => row.site_id));

  if (organizations.length === 0) {
    return inactiveAccountResponse();
  }

  const organizationResult = await admin
    .from("organizations")
    .select("id, status")
    .in("id", organizations);

  if (organizationResult.error) throw organizationResult.error;

  const activeOrganizationIds = uniqueValues(
    (organizationResult.data || [])
      .filter((organization: { status?: string | null }) => isActiveStatus(organization.status))
      .map((organization: { id: string }) => organization.id),
  );

  if (activeOrganizationIds.length !== organizations.length) {
    return inactiveAccountResponse();
  }

  const configuredModules = await loadEnabledModules(admin, organizationId ? [organizationId] : activeOrganizationIds);

  const permissionMap = new Map<string, AccountPermission>();

  const permissions = [
    ...((rolePermissionsResult.data || []) as AccountPermission[]),
    ...((legacyRoleSchema ? userPermissionsResult.data || [] : organizationId ? [] : userPermissionsResult.data || []) as AccountPermission[]),
    ...((organizationUserPermissionsResult.data || []) as AccountPermission[]),
  ];

  // A Platform Owner retains wildcard authority while a tenant hostname still
  // supplies the mandatory organization data scope. This matches mrc-main:
  // permission gates may pass, but every tenant query remains constrained by
  // serverTenantContext/serverOrganizationScope.
  if (organizationId && activeGlobalPlatformOwner) {
    permissions.push({ module_code: "*", action_code: "*", allowed: true });
  }

  // The legacy MRC application used allowed tenant role permissions as the
  // effective navigation entitlement. Keep that compatibility opt-in for
  // local review only; deployed environments continue to require the explicit
  // organization_modules catalog.
  const legacyEntitlementCompatEnabled = (process.env.NODE_ENV === "development" || process.env.VERCEL_ENV === "preview")
    && process.env.SITEQUBE_LEGACY_ENTITLEMENT_COMPAT === "true";
  const legacyPermissionModules = legacyEntitlementCompatEnabled
    ? uniqueValues(permissions
      .filter((permission) => permission.allowed === true && permission.action_code === "view")
      .map((permission) => permission.module_code))
    : [];
  const enabledModules = uniqueValues([...configuredModules, ...legacyPermissionModules]);

  permissions.forEach((permission) => {
    permissionMap.set(`${permission.module_code}:${permission.action_code}`, {
      module_code: permission.module_code,
      action_code: permission.action_code,
      allowed: permission.allowed,
    });
  });

  // A tenant Super Admin inherits the established action policy for every
  // module currently enabled for this organization. This is derived on every
  // access response, so later Platform Owner changes take effect immediately
  // without a one-time permission grant or a wildcard/global permission.
  if (organizationId && isOrganizationAdmin) {
    for (const moduleCode of enabledModules) {
      for (const actionCode of availableActionsForModule(moduleCode)) {
        permissionMap.set(`${moduleCode}:${actionCode}`, {
          module_code: moduleCode,
          action_code: actionCode,
          allowed: true,
        });
      }
    }
  }

  // Selected-organization Platform Owner access is derived from the active
  // entitlement, not persisted as tenant permissions. Keep the account
  // organization-scoped so downstream queries still receive organization
  // filters and cannot become a global tenant bypass.
  if (organizationId && activeGlobalPlatformOwner) {
    for (const moduleCode of enabledModules) {
      for (const actionCode of availableActionsForModule(moduleCode)) {
        permissionMap.set(`${moduleCode}:${actionCode}`, {
          module_code: moduleCode,
          action_code: actionCode,
          allowed: true,
        });
      }
    }
  }

  return {
    user,
    roleCodes,
    permissions: Array.from(permissionMap.values()),
    organizations,
    companies,
    sites,
    enabledModules,
    isGlobalAccess: false,
    canAccessControlPlane,
  } satisfies ActiveAccountContext;
}
