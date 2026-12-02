import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { recordAuditEvent } from "@/lib/auditEvent";
import { requirePermission } from "@/lib/serverPermissions";

function adminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const permission = await requirePermission(request, "roles", "edit");
    if ("response" in permission) return permission.response;

    const { id } = await params;
    const payload = await request.json().catch(() => ({}));
    const roleName = String(payload.role_name || "").trim();

    if (!id || !roleName) {
      return NextResponse.json(
        { error: "Role display name is required." },
        { status: 400 },
      );
    }

    const supabase = adminClient();
    const { data: existing, error: existingError } = await supabase
      .from("roles")
      .select("id, role_name, role_code, status, is_system_role")
      .eq("id", id)
      .maybeSingle();

    if (existingError) throw existingError;
    if (!existing) {
      return NextResponse.json({ error: "Role not found." }, { status: 404 });
    }

    const { data: role, error } = await supabase
      .from("roles")
      .update({ role_name: roleName })
      .eq("id", id)
      .select("id, role_name, role_code, status, is_system_role, created_at")
      .single();

    if (error) throw error;

    try {
      await recordAuditEvent(
        supabase,
        permission.user,
        {
          moduleCode: "roles",
          entityType: "role",
          recordId: role.id,
          recordNumber: role.role_code,
          action: "update",
          actionCategory: "security",
          activityLabel: "Updated Role Display Name",
          description: `Updated the display name for role ${role.role_code}.`,
          workflowStage: "Role Setup",
          oldValues: {
            role_name: existing.role_name,
            role_code: existing.role_code,
            is_system_role: existing.is_system_role,
          },
          newValues: {
            role_name: role.role_name,
            role_code: role.role_code,
            is_system_role: role.is_system_role,
          },
        },
        request,
      );
    } catch (auditError) {
      console.error("[Admin Audit] Role display-name audit failed", auditError);
    }

    return NextResponse.json({ role });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to update role display name." },
      { status: 500 },
    );
  }
}

async function assignedUsers(supabase: ReturnType<typeof adminClient>, roleId: string) {
  const { data: assignments, error: assignmentError } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("role_id", roleId);

  if (assignmentError) throw assignmentError;

  const userIds = Array.from(new Set((assignments || []).map((row) => row.user_id).filter(Boolean)));
  if (userIds.length === 0) return [];

  const { data: profiles, error: profileError } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("id", userIds);

  if (profileError) throw profileError;

  const profileById = new Map((profiles || []).map((profile) => [profile.id, profile]));
  return userIds.map((userId) => {
    const profile = profileById.get(userId);
    return {
      id: userId,
      full_name: profile?.full_name || null,
      email: profile?.email || null,
    };
  });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const permission = await requirePermission(request, "roles", "edit");
    if ("response" in permission) return permission.response;

    const { id } = await params;
    if (!id) return NextResponse.json({ error: "Role id is required." }, { status: 400 });

    const supabase = adminClient();
    const { data: role, error: roleError } = await supabase
      .from("roles")
      .select("id, role_name, role_code, status, is_system_role")
      .eq("id", id)
      .maybeSingle();

    if (roleError) throw roleError;
    if (!role) return NextResponse.json({ error: "Role not found." }, { status: 404 });

    if (role.is_system_role || ["platform_owner", "super_admin"].includes(role.role_code)) {
      return NextResponse.json(
        { error: "System roles, including Platform Owner and Super Admin, cannot be deleted." },
        { status: 403 },
      );
    }

    const users = await assignedUsers(supabase, id);
    if (users.length > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete ${role.role_name}: users are still assigned to it. Reassign these users first.`,
          assigned_users: users,
        },
        { status: 409 },
      );
    }

    const { data: deletedRole, error: deleteError } = await supabase
      .from("roles")
      .delete()
      .eq("id", id)
      .eq("is_system_role", false)
      .select("id, role_name, role_code, status, is_system_role")
      .maybeSingle();

    if (deleteError) {
      if (deleteError.code === "23503" || deleteError.message?.includes("user_roles")) {
        const currentUsers = await assignedUsers(supabase, id);
        return NextResponse.json(
          {
            error: `Cannot delete ${role.role_name}: a user assignment was added before deletion completed. Reassign the affected users first.`,
            assigned_users: currentUsers,
          },
          { status: 409 },
        );
      }
      throw deleteError;
    }

    if (!deletedRole) {
      return NextResponse.json({ error: "Role was not deleted because it changed or is protected." }, { status: 409 });
    }

    try {
      await recordAuditEvent(
        supabase,
        permission.user,
        {
          moduleCode: "roles",
          entityType: "role",
          recordId: deletedRole.id,
          recordNumber: deletedRole.role_code,
          action: "delete",
          actionCategory: "security",
          activityLabel: "Deleted Role",
          description: `Deleted role ${deletedRole.role_name}.`,
          workflowStage: "Role Setup",
          oldValues: deletedRole,
        },
        request,
      );
    } catch (auditError) {
      console.error("[Admin Audit] Role delete audit failed", auditError);
    }

    return NextResponse.json({ deleted: true, role: deletedRole });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to delete role." },
      { status: 500 },
    );
  }
}
