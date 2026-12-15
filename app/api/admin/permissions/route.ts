import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { recordAuditEvent } from "@/lib/auditEvent";
import { requirePlatformOwner } from "@/lib/serverPlatform";
import { requirePermission } from "@/lib/serverPermissions";
import { isValidPermissionAction } from "@/lib/permissionMatrix";

function adminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

async function authorize(request: Request, action: "view" | "edit") {
  const platform = await requirePlatformOwner(request);
  if (!("response" in platform)) return platform;
  return requirePermission(request, "permissions", action);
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

export async function GET(request: Request) {
  try {
    const permission = await authorize(request, "view");
    if ("response" in permission) return permission.response;

    const admin = adminClient();
    const roleQuery = admin.from("roles").select("id, organization_id, role_name, role_code, is_system_role").eq("status", "active").order("role_name");
    const scopedRoleQuery = permission.roleCodes.includes("platform_owner")
      ? roleQuery
      : roleQuery.eq("organization_id", (permission as any).tenantContext?.organizationId || "");
    const permissionsQuery = admin
      .from("role_permissions")
      .select("id, organization_id, role_id, module_code, action_code, allowed");
    const scopedPermissionsQuery = permission.roleCodes.includes("platform_owner")
      ? permissionsQuery
      : permissionsQuery.eq("organization_id", (permission as any).tenantContext?.organizationId || "");
    const [roles, modules, permissions] = await Promise.all([
      scopedRoleQuery,
      admin.from("erp_modules").select("id, module_group, module_code, module_name, sort_order, status").eq("status", "active"),
      scopedPermissionsQuery,
    ]);
    for (const result of [roles, modules, permissions]) if (result.error) throw result.error;
    const visibleRoles = (roles.data || []).filter((role: any) =>
      role.role_code !== "platform_owner" && role.is_system_role !== true ||
      role.role_code === "super_admin"
    );
    return NextResponse.json({ roles: visibleRoles, modules: modules.data || [], permissions: permissions.data || [] });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Failed to load permissions." }, { status: 500 });
  }
}

async function deleteScopedRolePermissions(
  admin: ReturnType<typeof adminClient>,
  roleId: string,
  organizationId: string | null,
  visibleModuleCodes: string[],
  visiblePermissionKeys: string[],
) {
  if (visiblePermissionKeys.length > 0) {
    const moduleCodes = Array.from(
      new Set(visiblePermissionKeys.map((key) => key.split(".")[0]).filter(Boolean))
    );

    if (moduleCodes.length === 0) return;

    let existingRowsQuery = admin
      .from("role_permissions")
      .select("id, module_code, action_code")
      .eq("role_id", roleId);
    existingRowsQuery = organizationId
      ? existingRowsQuery.eq("organization_id", organizationId)
      : existingRowsQuery.is("organization_id", null);
    const { data: existingRows, error: existingError } = await existingRowsQuery.in("module_code", moduleCodes);

    if (existingError) throw existingError;

    const idsToDelete = (existingRows || [])
      .filter((row) =>
        visiblePermissionKeys.includes(`${row.module_code}.${row.action_code}`)
      )
      .map((row) => row.id)
      .filter(Boolean);

    if (idsToDelete.length > 0) {
      const { error } = await admin
        .from("role_permissions")
        .delete()
        .in("id", idsToDelete);
      if (error) throw error;
    }

    return;
  }

  let deleteQuery = admin
    .from("role_permissions")
    .delete()
    .eq("role_id", roleId);
  deleteQuery = organizationId
    ? deleteQuery.eq("organization_id", organizationId)
    : deleteQuery.is("organization_id", null);
  const { error } = visibleModuleCodes.length > 0
    ? await deleteQuery.in("module_code", visibleModuleCodes)
    : await deleteQuery;

  if (error) throw error;
}

export async function PUT(request: Request) {
  try {
    const permission = await authorize(request, "edit");

    if ("response" in permission) {
      return permission.response;
    }

    const payload = await request.json().catch(() => ({}));
    const roleId = String(payload.role_id || "").trim();
    const permissions = Array.isArray(payload.permissions)
      ? payload.permissions
      : [];
    const visibleModuleCodes: string[] = Array.isArray(payload.visible_module_codes)
      ? Array.from(
          new Set(
            payload.visible_module_codes
              .map((moduleCode: any) => String(moduleCode || "").trim())
              .filter((moduleCode: string) => Boolean(moduleCode))
          )
        )
      : [];
    const visiblePermissionKeys = parseVisiblePermissionKeys(payload.visible_permission_keys);

    if (!roleId) {
      return NextResponse.json(
        { error: "Select a role first." },
        { status: 400 }
      );
    }

    const admin = adminClient();
    const organizationId = permission.roleCodes.includes("platform_owner")
      ? null
      : (permission as any).tenantContext?.organizationId || null;
    if (!permission.roleCodes.includes("platform_owner") && !organizationId) {
      return NextResponse.json({ error: "Tenant organization context is required." }, { status: 403 });
    }
    let roleQuery = admin
      .from("roles")
      .select("id, organization_id, role_name, role_code")
      .eq("id", roleId);
    if (organizationId) roleQuery = roleQuery.eq("organization_id", organizationId);
    const { data: role, error: roleError } = await roleQuery.maybeSingle();

    if (roleError) throw roleError;
    if (!role) {
      return NextResponse.json({ error: "Role is outside the authenticated organization." }, { status: 404 });
    }

    await deleteScopedRolePermissions(admin, roleId, organizationId, visibleModuleCodes, visiblePermissionKeys);

    const uniqueRows = new Map<string, any>();

    permissions
      .filter(
        (item: any) =>
          item.allowed === true &&
          (visiblePermissionKeys.length > 0
            ? visiblePermissionKeys.includes(`${String(item.module_code || "")}.${String(item.action_code || "")}`)
            : visibleModuleCodes.length > 0
              ? visibleModuleCodes.includes(String(item.module_code || ""))
              : true) &&
          isValidPermissionAction(
            String(item.module_code || ""),
            String(item.action_code || ""),
          ),
      )
      .forEach((item: any) => {
        uniqueRows.set(`${item.module_code}.${item.action_code}`, {
          role_id: roleId,
          module_code: item.module_code,
          action_code: item.action_code,
          allowed: true,
        });
      });

    const rows = Array.from(uniqueRows.values()).map((row) => ({ ...row, organization_id: organizationId }));

    if (rows.length > 0) {
      const { error: insertError } = await admin
        .from("role_permissions")
        .insert(rows);

      if (insertError) throw insertError;
    }

    try {
      await recordAuditEvent(admin, permission.user, {
        moduleCode: "permissions",
        entityType: "role_permission",
        recordId: roleId,
        recordNumber: role?.role_code || roleId,
        parentEntityType: "role",
        parentRecordId: roleId,
        action: "update",
        actionCategory: "security",
        activityLabel: "Updated Role Permissions",
        description: `Updated permissions for role ${role?.role_name || roleId}.`,
        workflowStage: "Permission Change",
        newValues: {
          role_id: roleId,
          role_name: role?.role_name || null,
          role_code: role?.role_code || null,
          permissions: rows,
          visible_module_codes: visibleModuleCodes,
          visible_permission_keys: visiblePermissionKeys,
          count: rows.length,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] Role permissions audit failed", auditError);
    }

    return NextResponse.json({ saved: true, count: rows.length });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to save permissions." },
      { status: 500 }
    );
  }
}
