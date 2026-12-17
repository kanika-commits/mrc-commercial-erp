import { NextResponse } from "next/server";
import { recordAuditEvent } from "@/lib/auditEvent";
import { platformAdminClient, requirePlatformOwner } from "@/lib/serverPlatform";
import { requirePermission } from "@/lib/serverPermissions";
import { isDuplicateRoleName, isProtectedPlatformOwner } from "@/lib/roleManagementRules";

async function auth(request: Request, action: "edit" | "delete") {
  const platform = await requirePlatformOwner(request);
  if ("response" in platform) return platform;
  return requirePermission(request, "roles", action);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await auth(request, "edit");
    if ("response" in access) return access.response;
    const { id } = await context.params;
    const admin = platformAdminClient();
    const { data: role, error } = await admin.from("roles").select("id,organization_id,role_name,role_code,is_system_role").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!role) return NextResponse.json({ error: "Role was not found." }, { status: 404 });
    if (isProtectedPlatformOwner(role)) return NextResponse.json({ error: "Protected system roles cannot be edited." }, { status: 409 });
    const tenantId = (access as any).tenantContext?.organizationId;
    if (!role.organization_id || !tenantId || role.organization_id !== tenantId) return NextResponse.json({ error: "Role is outside the active organization." }, { status: 403 });
    const body = await request.json().catch(() => ({}));
    const roleName = String(body.role_name || "").trim().replace(/\s+/g, " ");
    if (!roleName) return NextResponse.json({ error: "Role Name is required." }, { status: 400 });
    const { data: existingRoles, error: existingRolesError } = await admin
      .from("roles")
      .select("id, role_name")
      .eq("status", "active")
      .eq("organization_id", role.organization_id);
    if (existingRolesError) throw existingRolesError;
    if ((existingRoles || []).some((item: any) => item.id !== id && isDuplicateRoleName(roleName, [item]))) {
      return NextResponse.json({ error: "A role with this name already exists in this organization." }, { status: 409 });
    }
    const { error: updateError } = await admin.from("roles").update({ role_name: roleName }).eq("id", id).eq("organization_id", role.organization_id);
    if (updateError) throw updateError;
    await recordAuditEvent(admin, access.user, { organizationId: role.organization_id, moduleCode: "roles", entityType: "role", recordId: id, recordNumber: role.role_code, action: "update", actionCategory: "security", activityLabel: "Updated Role", description: `Updated role ${role.role_code}.`, oldValues: role, newValues: { role_name: roleName } }, request);
    return NextResponse.json({ ok: true });
  } catch (error: any) { return NextResponse.json({ error: error.message || "Failed to update role." }, { status: 500 }); }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await auth(request, "delete");
    if ("response" in access) return access.response;
    const { id } = await context.params;
    const admin = platformAdminClient();
    const { data: role, error } = await admin.from("roles").select("id,organization_id,role_code,is_system_role").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!role) return NextResponse.json({ error: "Role was not found." }, { status: 404 });
    if (isProtectedPlatformOwner(role) || role.role_code === "super_admin") return NextResponse.json({ error: "System roles cannot be deleted." }, { status: 409 });
    const tenantId = (access as any).tenantContext?.organizationId;
    if (!role.organization_id || (tenantId && role.organization_id !== tenantId)) return NextResponse.json({ error: "Role is outside the active organization." }, { status: 403 });
    const { count, error: assignedError } = await admin.from("user_roles").select("id", { count: "exact", head: true }).eq("role_id", id);
    if (assignedError) throw assignedError;
    if (count) return NextResponse.json({ error: "Role is assigned to users and cannot be deleted." }, { status: 409 });
    const { error: deleteError } = await admin.from("roles").delete().eq("id", id).eq("organization_id", role.organization_id);
    if (deleteError) throw deleteError;
    await recordAuditEvent(admin, access.user, { organizationId: role.organization_id, moduleCode: "roles", entityType: "role", recordId: id, recordNumber: role.role_code, action: "delete", actionCategory: "security", activityLabel: "Deleted Role", description: `Deleted role ${role.role_code}.` }, request);
    return NextResponse.json({ ok: true });
  } catch (error: any) { return NextResponse.json({ error: error.message || "Failed to delete role." }, { status: 500 }); }
}
