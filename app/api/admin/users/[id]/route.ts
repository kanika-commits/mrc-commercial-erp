import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sortCompanies } from "@/lib/companyOrdering";
import { effectiveOrganizationAccessStatus } from "@/lib/adminUserAccessStatus";
import { recordAuditEvent } from "@/lib/auditEvent";
import { requirePermission } from "@/lib/serverPermissions";
import { isValidPermissionAction } from "@/lib/permissionMatrix";
import {
  canAccessTargetUser,
  loadActorOrganizationScope,
  validateSubmittedUserScope,
} from "@/lib/adminUserScope";
import {
  loadEmployeeLinkOptions,
  loadLinkedEmployeeForUser,
  setUserEmployeeLink,
} from "@/app/api/admin/users/_employeeLinking";
import { resolveActiveOrganizationSelection, resolveTrustedHostOrganization } from "@/lib/serverOrganizationScope";
import { recordDisposableUserRecords } from "@/lib/disposableHrLabourUserTracking.server";
import { loadDisposableUserRecords } from "@/lib/disposableHrLabourUserTracking.server";

function adminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

async function resolveMutationOrganizationIds(supabase: any, request: Request, actorOrganizationIds: string[] | null) {
  if (actorOrganizationIds !== null) return actorOrganizationIds;
  const requested = new URL(request.url).searchParams.get("organization_id");
  let organizationId = requested || await resolveTrustedHostOrganization(supabase, request);
  if (!organizationId && process.env.NODE_ENV === "development" && new URL(request.url).hostname === "mrc.sitqubelocal.com") {
    const localOrganization = await supabase
      .from("organizations")
      .select("id")
      .eq("code", process.env.SITEQUBE_DEV_TENANT_CODE || "")
      .eq("status", "active")
      .maybeSingle();
    if (localOrganization.error) throw localOrganization.error;
    organizationId = localOrganization.data?.id || null;
  }
  const selected = organizationId ? await resolveActiveOrganizationSelection(supabase, null, organizationId) : null;
  return selected ? [selected] : [];
}

function parseVisiblePermissionKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return [];

  return Array.from(
    new Set(
      value
        .map((item) => String(item || "").trim())
        .filter((item): item is string => item.includes("."))
    )
  );
}

function isMissingScopedPermissionTable(error: any) {
  const text = String(error?.message || error?.details || error?.hint || "").toLowerCase();
  return (error?.code === "42P01" || error?.code === "PGRST205") && text.includes("organization_user_permissions");
}


async function deleteScopedUserPermissions(
  supabase: ReturnType<typeof adminClient>,
  userId: string,
  visibleModuleCodes: string[],
  visiblePermissionKeys: string[],
) {
  if (visiblePermissionKeys.length > 0) {
    const moduleCodes = Array.from(
      new Set(visiblePermissionKeys.map((key) => key.split(".")[0]).filter(Boolean))
    );

    if (moduleCodes.length === 0) return;

    const { data: existingRows, error: existingError } = await supabase
      .from("user_permissions")
      .select("id, module_code, action_code")
      .eq("user_id", userId)
      .in("module_code", moduleCodes);

    if (existingError) throw existingError;

    const idsToDelete = (existingRows || [])
      .filter((row) =>
        visiblePermissionKeys.includes(`${row.module_code}.${row.action_code}`)
      )
      .map((row) => row.id)
      .filter(Boolean);

    if (idsToDelete.length > 0) {
      const { error } = await supabase
        .from("user_permissions")
        .delete()
        .in("id", idsToDelete);
      if (error) throw error;
    }

    return;
  }

  const deletePermissionsQuery = supabase
    .from("user_permissions")
    .delete()
    .eq("user_id", userId);
  const { error } = visibleModuleCodes.length > 0
    ? await deletePermissionsQuery.in("module_code", visibleModuleCodes)
    : await deletePermissionsQuery;

  if (error) throw error;
}

async function loadActiveDisposablePermissionRun(
  supabase: ReturnType<typeof adminClient>,
  authUserId: string,
  organizationIds: string[],
) {
  if (!organizationIds.length) return null;
  const result = await supabase
    .from("disposable_hr_labour_test_runs")
    .select("run_id, organization_id, auth_user_id, status")
    .eq("auth_user_id", authUserId)
    .eq("status", "active")
    .in("organization_id", organizationIds);
  if (result.error) {
    if (["42P01", "PGRST205"].includes(result.error.code || "")) return null;
    throw result.error;
  }
  if ((result.data || []).length > 1) {
    // A user can legitimately appear in more than one tracker table/run
    // during a coordinated clone lifecycle. Resolve ownership through the
    // organization's authoritative active marker before refusing the save.
    // If the marker cannot identify exactly one run, remain fail-closed.
    const markers = await supabase
      .from("organizations")
      .select("id, is_disposable_test, disposable_test_run_id, disposable_test_status")
      .in("id", organizationIds);
    if (markers.error) throw markers.error;
    const markerByOrganization = new Map(
      (markers.data || []).map((row: any) => [row.id, row]),
    );
    const markerMatches = (result.data || []).filter((run: any) => {
      const marker = markerByOrganization.get(run.organization_id);
      return marker?.is_disposable_test === true &&
        marker.disposable_test_status === "active" &&
        marker.disposable_test_run_id === run.run_id;
    });
    if (markerMatches.length === 1) return markerMatches[0];
    throw new Error("Multiple active disposable runs exist for this user; refusing ambiguous permission ownership.");
  }
  return result.data?.[0] || null;
}

async function saveDisposableUserPermissions(
  supabase: ReturnType<typeof adminClient>,
  run: { run_id: string; organization_id: string; auth_user_id: string },
  permissionRows: Array<{ user_id: string; module_code: string; action_code: string; allowed: boolean }>,
) {
  const existing = await supabase
    .from("user_permissions")
    .select("id, module_code, action_code, allowed")
    .eq("user_id", run.auth_user_id);
  if (existing.error) throw existing.error;

  // Every existing row is protected in the disposable path. Rows not present
  // in the exact run manifest are pre-existing or ambiguous and must never be
  // deleted or altered by a runtime test save.
  const existingByKey = new Map((existing.data || []).map((row: any) => [
    `${row.module_code}.${row.action_code}`,
    row,
  ]));
  const tracked = await loadDisposableUserRecords(supabase, run.run_id, run.organization_id, run.auth_user_id);
  const trackedIds = new Set(tracked.filter((row) => row.resource_type === "permission_override").map((row) => row.row_id));
  const desired = new Map(permissionRows.map((row) => [`${row.module_code}.${row.action_code}`, row]));
  const inserts = permissionRows.filter((row) => !existingByKey.has(`${row.module_code}.${row.action_code}`));

  // Run-owned overrides are updated in place when their desired value is
  // retained. Pre-existing rows are deliberately left untouched.
  for (const row of existing.data || []) {
    if (trackedIds.has(row.id) && desired.has(`${row.module_code}.${row.action_code}`) && row.allowed !== true) {
      const updated = await supabase.from("user_permissions").update({ allowed: true }).eq("id", row.id).eq("user_id", run.auth_user_id);
      if (updated.error) throw updated.error;
    }
  }

  if (!inserts.length) return 0;
  const inserted = await supabase.from("user_permissions").insert(inserts).select("id");
  if (inserted.error) throw inserted.error;
  await recordDisposableUserRecords(supabase, {
    runId: run.run_id,
    organizationId: run.organization_id,
    authUserId: run.auth_user_id,
    records: (inserted.data || []).map((row: { id: string }) => ({
      resourceType: "permission_override",
      rowId: row.id,
      createdByRun: true,
      existedBefore: false,
    })),
  });
  return inserts.length;
}

async function requireUserPermission(request: Request, actionCode: "delete") {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const token = request.headers.get("authorization")?.replace("Bearer ", "");

  if (!token) {
    return { error: "Missing auth token.", status: 401 };
  }

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  const authClient = createClient(supabaseUrl, anonKey);
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const {
    data: { user },
    error: userError,
  } = await authClient.auth.getUser(token);

  if (userError) throw userError;

  if (!user) {
    return { error: "User not found.", status: 401 };
  }

  const { data: userRoles, error: userRolesError } = await supabase
    .from("user_roles")
    .select("role_id")
    .eq("user_id", user.id);

  if (userRolesError) throw userRolesError;

  const roleIds = (userRoles || []).map((row) => row.role_id).filter(Boolean);

  if (roleIds.length === 0) {
    return {
      error: `You do not have permission to ${actionCode} users.`,
      status: 403,
    };
  }

  const { data: roles, error: rolesError } = await supabase
    .from("roles")
    .select("id, role_code")
    .in("id", roleIds);

  if (rolesError) throw rolesError;

  const roleCodes = (roles || []).map((role) => role.role_code).filter(Boolean);

  if (roleCodes.includes("platform_owner")) {
    return { user };
  }

  const [
    { data: rolePermissions, error: rolePermissionError },
    { data: userPermissions, error: userPermissionError },
  ] = await Promise.all([
    supabase
      .from("role_permissions")
      .select("module_code, action_code, allowed")
      .in("role_id", roleIds),
    supabase
      .from("user_permissions")
      .select("module_code, action_code, allowed")
      .eq("user_id", user.id),
  ]);

  if (rolePermissionError) throw rolePermissionError;
  if (userPermissionError) throw userPermissionError;

  const allowed = [...(rolePermissions || []), ...(userPermissions || [])].some(
    (permission) =>
      permission.allowed === true &&
      ((permission.module_code === "*" && permission.action_code === "*") ||
        (permission.module_code === "users" &&
          permission.action_code === actionCode))
  );

  if (!allowed) {
    return {
      error: `You do not have permission to ${actionCode} users.`,
      status: 403,
    };
  }

  return { user };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const permission = await requirePermission(request, "users", "view");

    if ("response" in permission) {
      return permission.response;
    }

    const { id } = await params;
    const supabase = adminClient();
    const actorOrganizationIds = await loadActorOrganizationScope(
      supabase,
      permission
    );

    if (!(await canAccessTargetUser(supabase, actorOrganizationIds, id))) {
      return NextResponse.json(
        { error: "You do not have permission to access this user." },
        { status: 403 }
      );
    }

    const organizationsQuery = supabase
      .from("organizations")
      .select("id, name, code, status")
      .eq("status", "active")
      .order("name");
    const companiesQuery = supabase
      .from("companies")
      .select("id, organization_id, company_name, company_code, status")
      .eq("status", "active")
      .order("company_name");
    const sitesQuery = supabase
      .from("sites")
      .select("id, organization_id, company_id, site_name, site_code, status")
      .eq("status", "active")
      .order("site_name");

    const rolesQuery = supabase
      .from("roles")
      .select("id, role_name, role_code, status")
      .eq("status", "active")
      .order("role_name");

    const [
      profile,
      roles,
      organizations,
      companies,
      sites,
      modules,
      userRoles,
      accessRows,
      targetMembershipRows,
      userPermissions,
    ] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .eq("id", id)
        .maybeSingle(),
      rolesQuery,
      actorOrganizationIds
        ? organizationsQuery.in("id", actorOrganizationIds)
        : organizationsQuery,
      actorOrganizationIds
        ? companiesQuery.in("organization_id", actorOrganizationIds)
        : companiesQuery,
      actorOrganizationIds
        ? sitesQuery.in("organization_id", actorOrganizationIds)
        : sitesQuery,
      supabase
        .from("erp_modules")
        .select("id, module_group, module_code, module_name, sort_order")
        .or("status.eq.active,module_code.eq.dashboard"),
      supabase.from("user_roles").select("role_id, organization_id").eq("user_id", id),
      supabase
        .from("user_access_assignments")
        .select("organization_id, company_id, site_id")
        .eq("user_id", id),
      supabase
        .from("organization_memberships")
        .select("user_id, organization_id, membership_status")
        .eq("user_id", id)
        .in("organization_id", actorOrganizationIds || []),
      supabase
        .from("user_permissions")
        .select("module_code, action_code, allowed")
        .eq("user_id", id),
    ]);

    if (userRoles.error && userRoles.error.code === "42703") {
      const legacyUserRoles = await supabase.from("user_roles").select("role_id").eq("user_id", id);
      (userRoles as any).data = (legacyUserRoles.data || []).map((row: any) => ({ ...row, organization_id: null }));
      (userRoles as any).error = legacyUserRoles.error;
    }

    for (const result of [
      profile,
      roles,
      organizations,
      companies,
      sites,
      modules,
      userRoles,
      accessRows,
      targetMembershipRows,
      userPermissions,
    ]) {
      if (result.error) throw result.error;
    }

    const targetOrganizationIds = Array.from(new Set([
      ...(accessRows.data || []).map((row: any) => row.organization_id),
      ...(targetMembershipRows.data || []).map((row: any) => row.organization_id),
    ].filter(Boolean)));
    const scopedPermissionResult = targetOrganizationIds.length
      ? await supabase.from("organization_user_permissions")
        .select("organization_id, module_code, action_code, allowed")
        .eq("user_id", id)
        .in("organization_id", targetOrganizationIds)
      : { data: [], error: null };
    if (scopedPermissionResult.error && !isMissingScopedPermissionTable(scopedPermissionResult.error)) throw scopedPermissionResult.error;
    const [linkedEmployee, employeeOptions] = await Promise.all([
      loadLinkedEmployeeForUser(supabase, id, actorOrganizationIds, targetOrganizationIds),
      loadEmployeeLinkOptions(supabase, actorOrganizationIds, id, targetOrganizationIds),
    ]);

    const visibleRoleIds = (roles.data || []).map((role: any) => role.id).filter(Boolean);
    let rolePermissions =
      visibleRoleIds.length > 0
        ? await supabase
            .from("role_permissions")
            .select("organization_id, role_id, module_code, action_code, allowed")
            .in("role_id", visibleRoleIds)
        : { data: [], error: null };

    if (rolePermissions.error?.code === "42703") {
      rolePermissions = visibleRoleIds.length > 0
        ? await supabase
            .from("role_permissions")
            .select("role_id, module_code, action_code, allowed")
            .in("role_id", visibleRoleIds)
        : { data: [], error: null } as any;
    }
    if (rolePermissions.error) throw rolePermissions.error;

    const visibleRoles = (roles.data || []).filter((role: any) => role.role_code !== "platform_owner");
    const visibleRoleIdSet = new Set(visibleRoles.map((role: any) => role.id));

    return NextResponse.json({
      profile: profile.data,
      roles: visibleRoles,
      organizations: organizations.data || [],
      companies: sortCompanies(companies.data || []),
      sites: sites.data || [],
      modules: modules.data || [],
      userRoles: userRoles.data || [],
      accessRows: accessRows.data || [],
      targetOrganizationIds,
      userPermissions: userPermissions.data || [],
      organizationUserPermissions: scopedPermissionResult.data || [],
      rolePermissions: (rolePermissions.data || []).filter((row: any) => visibleRoleIdSet.has(row.role_id)),
      linkedEmployee,
      employeeOptions,
      memberships: targetMembershipRows.data || [],
      effectiveStatus: effectiveOrganizationAccessStatus(targetMembershipRows.data || [], id, linkedEmployee ? [{ user_id: id, organization_id: linkedEmployee.organization_id, employee_status: linkedEmployee.status }] : []),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load user access." },
      { status: 500 }
    );
  }
}

function uniqueRows<T>(rows: T[], keyFor: (row: T) => string) {
  return Array.from(new Map(rows.map((row) => [keyFor(row), row])).values());
}

type RoleRow = {
  user_id: string;
  role_id: string;
  organization_id: string | null;
};

type AccessRow = {
  user_id: string;
  organization_id: string | null;
  company_id: string | null;
  site_id: string | null;
};

type PermissionRow = {
  user_id: string;
  module_code: string;
  action_code: string;
  allowed: boolean;
};

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const permission = await requirePermission(request, "users", "edit");

    if ("response" in permission) {
      return permission.response;
    }

    const { id } = await params;
    const body = await request.json();
    const {
      full_name,
      role_ids,
      organization_ids,
      company_ids,
      site_ids,
      user_permissions,
      organization_user_permissions,
      visible_module_codes,
      visible_permission_keys,
      linked_employee_id,
      selected_organization_id,
    } = body;
    const hasNameUpdate = Object.prototype.hasOwnProperty.call(body, "full_name");
    const hasAccessUpdate =
      Object.prototype.hasOwnProperty.call(body, "role_ids") ||
      Object.prototype.hasOwnProperty.call(body, "organization_ids") ||
      Object.prototype.hasOwnProperty.call(body, "company_ids") ||
      Object.prototype.hasOwnProperty.call(body, "site_ids") ||
      Object.prototype.hasOwnProperty.call(body, "user_permissions");
    const hasLinkUpdate = Object.prototype.hasOwnProperty.call(body, "linked_employee_id");

    const trimmedFullName = hasNameUpdate ? String(full_name || "").trim() : null;

    if (hasNameUpdate && !trimmedFullName) {
      return NextResponse.json(
        { error: "User name is required." },
        { status: 400 }
      );
    }

    if (!hasNameUpdate && !hasAccessUpdate && !hasLinkUpdate) {
      return NextResponse.json(
        { error: "No user changes were provided." },
        { status: 400 }
      );
    }

    if (hasAccessUpdate && (!Array.isArray(role_ids) || role_ids.length === 0)) {
      return NextResponse.json(
        { error: "Select at least one role." },
        { status: 400 }
      );
    }

    if (
      hasAccessUpdate &&
      (!Array.isArray(organization_ids) || organization_ids.length === 0)
    ) {
      return NextResponse.json(
        { error: "Select at least one organization." },
        { status: 400 }
      );
    }

    const supabase = adminClient();
    const actorOrganizationIds = await loadActorOrganizationScope(
      supabase,
      permission
    );

    if (!(await canAccessTargetUser(supabase, actorOrganizationIds, id))) {
      return NextResponse.json(
        { error: "You do not have permission to edit this user." },
        { status: 403 }
      );
    }

    let roleOrganizationById = new Map<string, string | null>();
    let legacyUserRoles = false;

    if (hasAccessUpdate) {
      const { data: existingUserRoles, error: existingUserRolesError } = await supabase
        .from("user_roles")
        .select("role_id, organization_id")
        .eq("user_id", id);

      if (existingUserRolesError) {
        if (existingUserRolesError.code === "42703") {
          const legacy = await supabase.from("user_roles").select("role_id").eq("user_id", id);
          if (legacy.error) throw legacy.error;
          legacyUserRoles = true;
          (existingUserRoles as any).data = (legacy.data || []).map((row: any) => ({ ...row, organization_id: null }));
        } else {
          throw existingUserRolesError;
        }
      }

      const currentRoleIds = (existingUserRoles || [])
        .map((role) => role.role_id)
        .filter(Boolean);
      const submittedRoleIds = (role_ids || []).filter(Boolean);
      const roleIdsToCheck = Array.from(
        new Set([...currentRoleIds, ...submittedRoleIds])
      );

      const { data: roleRowsForValidation, error: roleValidationError } =
        roleIdsToCheck.length > 0
          ? await supabase
              .from("roles")
              .select("id, role_code")
              .in("id", roleIdsToCheck)
          : { data: [], error: null };

      if (roleValidationError) {
        if (roleValidationError.code === "42703") {
          return NextResponse.json({ error: "Organization-scoped role administration is not initialized." }, { status: 503 });
        }
        throw roleValidationError;
      }

      // Roles are shared in the deployed schema. Organization scope is carried
      // by user_roles and user_access_assignments, not by roles.organization_id.
      roleOrganizationById = new Map((roleRowsForValidation || []).map((role: any) => [role.id, legacyUserRoles ? null : null]));
      if ((roleRowsForValidation || []).some((role: any) => role.role_code === "platform_owner")) {
        return NextResponse.json({ error: "Platform Owner roles cannot be assigned from User Access." }, { status: 403 });
      }

      const platformOwnerRoleIds = new Set(
        (roleRowsForValidation || [])
          .filter((role) => role.role_code === "platform_owner")
          .map((role) => role.id)
      );
      const targetIsPlatformOwner = currentRoleIds.some((roleId) =>
        platformOwnerRoleIds.has(roleId)
      );
      const payloadAssignsPlatformOwner = submittedRoleIds.some((roleId: string) =>
        platformOwnerRoleIds.has(roleId)
      );

      if (targetIsPlatformOwner || payloadAssignsPlatformOwner) {
        return NextResponse.json(
          {
            error:
              "Platform Owner is a system identity and cannot be changed through user management.",
          },
          { status: 403 }
        );
      }
    }

    if (hasAccessUpdate) {
      const scopeValidation = await validateSubmittedUserScope(
        supabase,
        actorOrganizationIds,
        {
          organizationIds: organization_ids || [],
          companyIds: company_ids || [],
          siteIds: site_ids || [],
        }
      );

      if (!scopeValidation.allowed) {
        return NextResponse.json(
          { error: scopeValidation.error },
          { status: 403 }
        );
      }
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (profileError) throw profileError;

    if (!profile) {
      return NextResponse.json(
        { error: "User profile was not found." },
        { status: 404 }
      );
    }

    if (hasNameUpdate) {
      const { error: updateProfileError } = await supabase
        .from("profiles")
        .update({ full_name: trimmedFullName })
        .eq("id", id);

      if (updateProfileError) throw updateProfileError;

      if (!hasAccessUpdate) {
        if (hasLinkUpdate) {
          const linkResult = await setUserEmployeeLink(supabase, request, permission, {
            userId: id,
            employeeId: linked_employee_id,
            actorOrganizationIds,
            selectedOrganizationIds: Array.isArray(organization_ids) ? organization_ids : null,
          });

          if ("error" in linkResult) {
            return NextResponse.json(
              { error: linkResult.error },
              { status: linkResult.status }
            );
          }
        }

        try {
          await recordAuditEvent(supabase, permission.user, {
            organizationId: actorOrganizationIds?.[0] || null,
            moduleCode: "users",
            entityType: "user",
            recordId: id,
            recordNumber: profile.email || id,
            action: "update",
            actionCategory: "security",
            activityLabel: "Updated User Profile",
            description: `Updated ERP user ${trimmedFullName}.`,
            workflowStage: "User Profile",
            oldValues: profile,
            newValues: {
              full_name: trimmedFullName,
              linked_employee_id: hasLinkUpdate ? linked_employee_id || null : undefined,
            },
          }, request);
        } catch (auditError) {
          console.error("[Admin Audit] User profile update audit failed", auditError);
        }

        return NextResponse.json({
          user_id: id,
          full_name: trimmedFullName,
          profile_updated: true,
          linked_employee_id: hasLinkUpdate ? linked_employee_id || null : undefined,
        });
      }
    }

    if (hasLinkUpdate && !hasAccessUpdate) {
      const selectedOrganizationId = typeof selected_organization_id === "string" ? selected_organization_id.trim() : "";
      if (!selectedOrganizationId) {
        return NextResponse.json({ error: "Select exactly one organization before saving an employee link." }, { status: 400 });
      }
      const [{ data: targetAssignment, error: targetAssignmentError }, { data: targetMembership, error: targetMembershipError }] = await Promise.all([
        supabase
          .from("user_access_assignments")
          .select("organization_id")
          .eq("user_id", id)
          .eq("organization_id", selectedOrganizationId)
          .limit(1)
          .maybeSingle(),
        supabase
          .from("organization_memberships")
          .select("organization_id")
          .eq("user_id", id)
          .eq("organization_id", selectedOrganizationId)
          .eq("membership_status", "active")
          .limit(1)
          .maybeSingle(),
      ]);
      if (targetAssignmentError) throw targetAssignmentError;
      if (targetMembershipError) throw targetMembershipError;
      if (!targetAssignment && !targetMembership) return NextResponse.json({ error: "The user is not assigned or actively a member of the selected organization." }, { status: 403 });
      const linkResult = await setUserEmployeeLink(supabase, request, permission, {
        userId: id,
        employeeId: linked_employee_id,
        actorOrganizationIds,
        selectedOrganizationIds: [selectedOrganizationId],
      });

      if ("error" in linkResult) {
        return NextResponse.json(
          { error: linkResult.error },
          { status: linkResult.status }
        );
      }

      const savedLink = linkResult as { linked_employee_id: string | null; link_changed: boolean };

      try {
        await recordAuditEvent(supabase, permission.user, {
          organizationId: actorOrganizationIds?.[0] || null,
          moduleCode: "users",
          entityType: "user",
          recordId: id,
          recordNumber: profile.email || id,
          action: "update",
          actionCategory: "security",
          activityLabel: "Updated User Employee Link",
          description: `Updated employee link for ERP user ${profile.email || id}.`,
          workflowStage: "User Access",
          newValues: {
            linked_employee_id: savedLink.linked_employee_id,
            link_changed: savedLink.link_changed,
          },
        }, request);
      } catch (auditError) {
        console.error("[Admin Audit] User employee link audit failed", auditError);
      }

      return NextResponse.json({
        user_id: id,
        linked_employee_id: savedLink.linked_employee_id,
        link_changed: savedLink.link_changed,
      });
    }

    const { data: selectedSites, error: siteError } = site_ids?.length
      ? await supabase
          .from("sites")
          .select("id, company_id, organization_id")
          .in("id", site_ids)
      : { data: [], error: null };

    if (siteError) throw siteError;

    const companyIds = Array.from(
      new Set([
        ...(company_ids || []),
        ...(selectedSites || []).map((site) => site.company_id).filter(Boolean),
      ])
    );

    const { data: selectedCompanies, error: companyError } = companyIds.length
      ? await supabase
          .from("companies")
          .select("id, organization_id")
          .in("id", companyIds)
      : { data: [], error: null };

    if (companyError) throw companyError;

    const companyById = new Map(
      (selectedCompanies || []).map((company) => [company.id, company])
    );
    const siteById = new Map((selectedSites || []).map((site) => [site.id, site]));

    const roleRows = uniqueRows<RoleRow>(
      role_ids.map((roleId: string) => legacyUserRoles
        ? ({ user_id: id, role_id: roleId } as RoleRow)
        : ({ user_id: id, role_id: roleId, organization_id: roleOrganizationById.get(roleId) || null })),
      (row) => `${row.user_id}.${row.role_id}`
    );

    const accessRows = uniqueRows<AccessRow>(
      [
        ...organization_ids.map((organizationId: string) => ({
          user_id: id,
          organization_id: organizationId,
          company_id: null,
          site_id: null,
        })),
        ...(company_ids || []).map((companyId: string) => {
          const company = companyById.get(companyId);

          return {
            user_id: id,
            organization_id: company?.organization_id || null,
            company_id: companyId,
            site_id: null,
          };
        }),
        ...(site_ids || []).map((siteId: string) => {
          const site = siteById.get(siteId);
          const company = site?.company_id ? companyById.get(site.company_id) : null;

          return {
            user_id: id,
            organization_id: company?.organization_id || organization_ids[0] || null,
            company_id: site?.company_id || null,
            site_id: siteId,
          };
        }),
      ],
      (row) => `${row.user_id}.${row.organization_id || ""}.${row.company_id || ""}.${row.site_id || ""}`
    );

    const visibleModuleCodes: string[] = Array.isArray(visible_module_codes)
      ? Array.from(
          new Set(
            visible_module_codes
              .map((moduleCode: any) => String(moduleCode || "").trim())
              .filter((moduleCode: string) => Boolean(moduleCode))
          )
        )
      : [];
    const visiblePermissionKeys = parseVisiblePermissionKeys(visible_permission_keys);

    const permissionRows = uniqueRows<PermissionRow>(
      (user_permissions || [])
        .filter(
          (permission: any) =>
            permission.allowed === true &&
            (visiblePermissionKeys.length > 0
              ? visiblePermissionKeys.includes(`${String(permission.module_code || "")}.${String(permission.action_code || "")}`)
              : visibleModuleCodes.length > 0
                ? visibleModuleCodes.includes(String(permission.module_code || ""))
                : true) &&
            isValidPermissionAction(
              String(permission.module_code || ""),
              String(permission.action_code || ""),
            ),
        )
        .map((permission: any) => ({
          user_id: id,
          module_code: permission.module_code,
          action_code: permission.action_code,
          allowed: true,
        })),
      (row) => `${row.user_id}.${row.module_code}.${row.action_code}`
    );

    const exactRun = await loadActiveDisposablePermissionRun(supabase, id, organization_ids || []);
    if (Object.prototype.hasOwnProperty.call(body, "user_permissions") && exactRun) {
      // Disposable users are append/idempotent here: preserve every existing
      // role and access assignment, including the tracked site assignment.
      const [existingRoles, existingAccess] = await Promise.all([
        supabase.from("user_roles").select("id, role_id, organization_id").eq("user_id", id).eq("organization_id", exactRun.organization_id),
        supabase.from("user_access_assignments").select("id, company_id, site_id, organization_id").eq("user_id", id).eq("organization_id", exactRun.organization_id),
      ]);
      if (existingRoles.error) throw existingRoles.error;
      if (existingAccess.error) throw existingAccess.error;
      const roleKeys = new Set((existingRoles.data || []).map((row: any) => `${row.role_id}.${row.organization_id}`));
      const accessKeys = new Set((existingAccess.data || []).map((row: any) => `${row.company_id || ""}.${row.site_id || ""}.${row.organization_id}`));
      const missingRoles = roleRows.filter((row: any) => !roleKeys.has(`${row.role_id}.${row.organization_id}`));
      const missingAccess = accessRows.filter((row: any) => !accessKeys.has(`${row.company_id || ""}.${row.site_id || ""}.${row.organization_id}`));
      if (missingRoles.length) {
        const inserted = await supabase.from("user_roles").insert(missingRoles).select("id");
        if (inserted.error) throw inserted.error;
        await recordDisposableUserRecords(supabase, { runId: exactRun.run_id, organizationId: exactRun.organization_id, authUserId: id, records: (inserted.data || []).map((row: any) => ({ resourceType: "role_link", rowId: row.id, createdByRun: true, existedBefore: false })) });
      }
      if (missingAccess.length) {
        const inserted = await supabase.from("user_access_assignments").insert(missingAccess).select("id");
        if (inserted.error) throw inserted.error;
        await recordDisposableUserRecords(supabase, { runId: exactRun.run_id, organizationId: exactRun.organization_id, authUserId: id, records: (inserted.data || []).map((row: any) => ({ resourceType: "access_assignment", rowId: row.id, createdByRun: true, existedBefore: false })) });
      }
    } else if (Object.prototype.hasOwnProperty.call(body, "user_permissions")) {
      let deleteRolesQuery = supabase.from("user_roles").delete().eq("user_id", id);
      if (legacyUserRoles) {
        // Shared legacy role links cannot be deleted by organization without
        // risking another organization's access. Preserve them and add only
        // missing requested links below.
      } else if (actorOrganizationIds !== null) {
        if (actorOrganizationIds.length === 0) return NextResponse.json({ error: "No authenticated organization scope." }, { status: 403 });
        deleteRolesQuery = deleteRolesQuery.in("organization_id", actorOrganizationIds);
      }
      const { error: deleteRolesError } = legacyUserRoles ? { error: null } : await deleteRolesQuery;
      if (deleteRolesError) {
        if (deleteRolesError.code === "42703") return NextResponse.json({ error: "Organization-scoped role administration is not initialized." }, { status: 503 });
        throw deleteRolesError;
      }
      if (roleRows.length > 0) {
        const { error: insertRolesError } = await supabase.from("user_roles").insert(roleRows);
        if (insertRolesError) throw insertRolesError;
      }
      const accessOrganizations = Array.from(new Set(organization_ids || []));
      const deleteAccessQuery = supabase.from("user_access_assignments").delete().eq("user_id", id);
      const { error: deleteAccessError } = accessOrganizations.length ? await deleteAccessQuery.in("organization_id", accessOrganizations) : { error: null };
      if (deleteAccessError) throw deleteAccessError;
      if (accessRows.length > 0) {
        const { error: insertAccessError } = await supabase.from("user_access_assignments").insert(accessRows);
        if (insertAccessError) throw insertAccessError;
      }
    }

    let permissionsSaved = 0;
    if (exactRun) {
      permissionsSaved = await saveDisposableUserPermissions(supabase, exactRun, permissionRows);
    } else {
      await deleteScopedUserPermissions(supabase, id, visibleModuleCodes, visiblePermissionKeys);
      if (permissionRows.length > 0) {
        const { error: insertPermissionsError } = await supabase
          .from("user_permissions")
          .insert(permissionRows);
        if (insertPermissionsError) throw insertPermissionsError;
        permissionsSaved = permissionRows.length;
      }
    }

    if (Object.prototype.hasOwnProperty.call(body, "organization_user_permissions")) {
      const selectedOrganizationId = String(selected_organization_id || "").trim();
      if (!selectedOrganizationId || !Array.isArray(organization_user_permissions)) {
        return NextResponse.json({ error: "Select exactly one organization before editing direct permissions." }, { status: 400 });
      }
      if (!(organization_ids || []).map(String).includes(selectedOrganizationId)) {
        return NextResponse.json({ error: "Direct permissions must belong to the selected organization." }, { status: 400 });
      }
      const scopedRows = uniqueRows<any>(organization_user_permissions.map((row: any) => ({
        organization_id: selectedOrganizationId,
        user_id: id,
        module_code: String(row.module_code || "").trim(),
        action_code: String(row.action_code || "").trim(),
        allowed: row.allowed === true,
      })).filter((row: any) => row.module_code && row.action_code), (row: any) => `${row.module_code}.${row.action_code}`);
      const { error: deleteError } = await supabase.from("organization_user_permissions").delete().eq("user_id", id).eq("organization_id", selectedOrganizationId);
      if (deleteError) throw deleteError;
      if (scopedRows.length) {
        const { error: insertError } = await supabase.from("organization_user_permissions").insert(scopedRows);
        if (insertError) throw insertError;
        permissionsSaved += scopedRows.length;
      }
    }


    let linkResult: any = null;
    if (hasLinkUpdate) {
      linkResult = await setUserEmployeeLink(supabase, request, permission, {
        userId: id,
        employeeId: linked_employee_id,
        actorOrganizationIds,
        selectedOrganizationIds: Array.isArray(organization_ids) ? organization_ids : null,
      });

      if ("error" in linkResult) {
        return NextResponse.json(
          { error: linkResult.error },
          { status: linkResult.status }
        );
      }
    }

    try {
      await recordAuditEvent(supabase, permission.user, {
        organizationId: organization_ids?.[0] || actorOrganizationIds?.[0] || null,
        moduleCode: "users",
        entityType: "user",
        recordId: id,
        recordNumber: profile.email || id,
        action: "update",
        actionCategory: "security",
        activityLabel: "Updated User Access",
        description: `Updated ERP access for user ${profile.email || id}.`,
        workflowStage: "User Access",
        oldValues: { profile },
        newValues: {
          role_ids,
          organization_ids,
          company_ids,
          site_ids,
          roles_saved: roleRows.length,
          access_saved: accessRows.length,
          permissions_saved: permissionsSaved,
          linked_employee_id: linkResult?.linked_employee_id,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] User access update audit failed", auditError);
    }

    return NextResponse.json({
      user_id: id,
      roles_saved: roleRows.length,
      access_saved: accessRows.length,
      permissions_saved: permissionsSaved,
      linked_employee_id: linkResult?.linked_employee_id,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to save user access." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const permission = await requirePermission(request, "users", "edit");

    if ("response" in permission) {
      return permission.response;
    }

    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "").trim();

    if (action === "update_status") {
      const status = String(body.status || "").trim();
      if (!["active", "inactive"].includes(status)) {
        return NextResponse.json({ error: "Unsupported user status." }, { status: 400 });
      }

      const supabase = adminClient();
      const actorOrganizationIds = await loadActorOrganizationScope(supabase, permission);
      if (!(await canAccessTargetUser(supabase, actorOrganizationIds, id))) {
        return NextResponse.json(
          { error: "You do not have permission to update this user." },
          { status: 403 },
        );
      }

      const { data: profile, error } = await supabase
        .from("profiles")
        .update({ status })
        .eq("id", id)
        .select("id, status")
        .maybeSingle();
      if (error) throw error;
      if (!profile) return NextResponse.json({ error: "User profile was not found." }, { status: 404 });
      return NextResponse.json({ user_id: id, status: profile.status });
    }

    if (action !== "reset_password") {
      return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
    }

    const newPassword = String(body.new_password || "");
    const confirmationText = String(body.confirmation_text || "").trim();

    if (confirmationText !== "RESET") {
      return NextResponse.json(
        { error: "Type RESET to confirm password reset." },
        { status: 400 }
      );
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters." },
        { status: 400 }
      );
    }

    const supabase = adminClient();
    const actorOrganizationIds = await loadActorOrganizationScope(
      supabase,
      permission
    );

    if (!(await canAccessTargetUser(supabase, actorOrganizationIds, id))) {
      return NextResponse.json(
        { error: "You do not have permission to reset this user's password." },
        { status: 403 }
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (profileError) throw profileError;

    if (!profile) {
      return NextResponse.json(
        { error: "User profile was not found." },
        { status: 404 }
      );
    }

    const { error: resetError } = await supabase.auth.admin.updateUserById(id, {
      password: newPassword,
    });

    if (resetError) throw resetError;

    try {
      await recordAuditEvent(supabase, permission.user, {
        organizationId: actorOrganizationIds?.[0] || null,
        moduleCode: "users",
        entityType: "user",
        recordId: id,
        recordNumber: profile.email || id,
        action: "update",
        actionCategory: "security",
        activityLabel: "Reset User Password",
        description: `Reset password for ERP user ${profile.email || id}.`,
        workflowStage: "Password Reset",
        newValues: { password_reset: true },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] User password reset audit failed", auditError);
    }

    return NextResponse.json({ user_id: id, password_reset: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to reset password." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const access = await requirePermission(request, "users", "delete");

    if ("response" in access) {
      return access.response;
    }

    const { id } = await params;

    if (access.user.id === id) {
      return NextResponse.json(
        { error: "You cannot delete your own app user record." },
        { status: 400 }
      );
    }

    const supabase = adminClient();
    const actorOrganizationIds = await loadActorOrganizationScope(supabase, access);
    const mutationOrganizationIds = await resolveMutationOrganizationIds(supabase, request, actorOrganizationIds);
    if (mutationOrganizationIds.length === 0) return NextResponse.json({ error: "An organization selection is required before changing access." }, { status: 400 });

    if (!(await canAccessTargetUser(supabase, actorOrganizationIds, id))) {
      return NextResponse.json(
        { error: "You do not have permission to delete this user." },
        { status: 403 }
      );
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (profileError) throw profileError;

    if (!profile) {
      return NextResponse.json(
        { error: "User profile was not found." },
        { status: 404 }
      );
    }

    const { data: targetUserRoles, error: targetRolesError } = await supabase
      .from("user_roles")
      .select("role_id")
      .eq("user_id", id);
    if (targetRolesError) throw targetRolesError;
    const targetRoleIds = (targetUserRoles || []).map((row: any) => row.role_id).filter(Boolean);
    const { data: targetRoles, error: targetRoleLookupError } = targetRoleIds.length
      ? await supabase.from("roles").select("role_code").in("id", targetRoleIds)
      : { data: [], error: null };
    if (targetRoleLookupError) throw targetRoleLookupError;
    const isPlatformOwner = (targetRoles || []).some((row: any) => row.role_code === "platform_owner");
    if (isPlatformOwner || profile.email === "office@mrcgroup.in") {
      return NextResponse.json({ error: "Protected Platform Owner accounts cannot be deactivated." }, { status: 403 });
    }

    const { data: updatedMemberships, error: membershipError } = await supabase
      .from("organization_memberships")
      .update({ membership_status: "suspended" })
      .eq("user_id", id)
      .in("organization_id", mutationOrganizationIds)
      .eq("membership_status", "active")
      .select("user_id, organization_id, membership_status");
    if (membershipError) throw membershipError;
    if (!updatedMemberships?.length) return NextResponse.json({ error: "No active membership in your authorized organization scope was found; access was not changed." }, { status: 409 });

    const { error: accessError } = await supabase
      .from("user_access_assignments")
      .delete()
      .eq("user_id", id)
      .in("organization_id", mutationOrganizationIds);
    if (accessError) {
      await supabase.from("organization_memberships")
        .update({ membership_status: "active" })
        .eq("user_id", id)
        .in("organization_id", updatedMemberships.map((row: any) => row.organization_id))
        .in("membership_status", ["suspended", "revoked"]);
      throw accessError;
    }

    const { data: verifiedMemberships, error: verifyMembershipError } = await supabase
      .from("organization_memberships")
      .select("user_id, organization_id, membership_status")
      .eq("user_id", id)
      .in("organization_id", updatedMemberships.map((row: any) => row.organization_id));
    if (verifyMembershipError) throw verifyMembershipError;
    const stillActive = (verifiedMemberships || []).filter((row: any) => row.membership_status === "active");
    if (stillActive.length > 0) {
      return NextResponse.json({ error: "Deactivation was not persisted; active membership remains." }, { status: 500 });
    }

    try {
      await recordAuditEvent(supabase, access.user, {
        organizationId: mutationOrganizationIds[0] || null,
        moduleCode: "users",
        entityType: "user",
        recordId: id,
        recordNumber: profile.email || id,
        action: "deactivate",
        actionCategory: "security",
        activityLabel: "Deactivated User Access",
        description: `Deactivated ERP access for ${profile.email || id} in the permitted organization scope.`,
        oldValues: profile,
        deleteSnapshot: {
          documentType: "User",
          documentId: id,
          documentNumber: profile.email || id,
          deletionReason: "ERP access deactivated; profile and historical references preserved.",
          recordSnapshot: profile,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] User delete audit failed", auditError);
    }

    return NextResponse.json({
      user_id: id,
      deactivated: true,
      deleted: false,
      auth_user_deleted: false,
      effectiveStatus: "inactive",
      verifiedMemberships,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to delete user." },
      { status: 500 }
    );
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const permission = await requirePermission(request, "users", "delete");
    if ("response" in permission) return permission.response;
    const { id } = await params;
    const supabase = adminClient();
    const actorOrganizationIds = await loadActorOrganizationScope(supabase, permission);
    if (!(await canAccessTargetUser(supabase, actorOrganizationIds, id))) {
      return NextResponse.json({ error: "You do not have permission to access this user." }, { status: 403 });
    }

    const { data: profile, error: profileError } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile) return NextResponse.json({ error: "User profile was not found." }, { status: 404 });

    const { data: roleRows, error: roleError } = await supabase.from("user_roles").select("role_id").eq("user_id", id);
    if (roleError) throw roleError;
    const roleIds = (roleRows || []).map((row: any) => row.role_id).filter(Boolean);
    const { data: ownerRoles, error: ownerError } = roleIds.length
      ? await supabase.from("roles").select("role_code").in("id", roleIds)
      : { data: [], error: null };
    if (ownerError) throw ownerError;
    if ((ownerRoles || []).some((row: any) => row.role_code === "platform_owner") || profile.email === "office@mrcgroup.in") {
      return NextResponse.json({ error: "Protected Platform Owner accounts cannot be reactivated from User Access." }, { status: 403 });
    }

    const { data: linkedEmployees, error: employeeError } = await supabase
      .from("hr_employees").select("id, status").eq("user_id", id).in("organization_id", actorOrganizationIds || []);
    if (employeeError && employeeError.code !== "42P01") throw employeeError;
    if ((linkedEmployees || []).some((employee: any) => String(employee.status).toLowerCase() !== "active")) {
      return NextResponse.json({ error: "Reactivate the explicitly linked employee before restoring user access." }, { status: 409 });
    }

    const { data: updatedMemberships, error: membershipError } = await supabase
      .from("organization_memberships").update({ membership_status: "active" })
      .eq("user_id", id).in("organization_id", actorOrganizationIds || [])
        .in("membership_status", ["suspended", "revoked"]).select("user_id, organization_id, membership_status");
    if (membershipError) throw membershipError;
    if (!updatedMemberships?.length) return NextResponse.json({ error: "No inactive membership in your authorized organization scope was found; access was not changed." }, { status: 409 });

    try {
      await recordAuditEvent(supabase, permission.user, {
        organizationId: actorOrganizationIds?.[0] || null, moduleCode: "users", entityType: "user", recordId: id,
        recordNumber: profile.email || id, action: "reactivate", actionCategory: "security",
        activityLabel: "Reactivated User Access", description: `Reactivated ERP access for ${profile.email || id} in the permitted organization scope.`,
      }, request);
    } catch (auditError) { console.error("[Admin Audit] User reactivation audit failed", auditError); }
    return NextResponse.json({ user_id: id, reactivated: true, memberships: updatedMemberships });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to reactivate user access." }, { status: 500 });
  }
}
