import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { recordAuditEvent } from "@/lib/auditEvent";
import { requirePlatformOwner } from "@/lib/serverPlatform";
import { requirePermission } from "@/lib/serverPermissions";
import { isDuplicateRoleName, normalizeRoleName } from "@/lib/roleManagementRules";

async function authorize(request: Request, action: "view" | "add") {
  const platform = await requirePlatformOwner(request);
  if (!("response" in platform)) return platform;
  return requirePermission(request, "roles", action);
}

export async function GET(request: Request) {
  try {
    const permission = await authorize(request, "view");

    if ("response" in permission) {
      return permission.response;
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

    if (!serviceRoleKey) {
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const query = supabase
      .from("roles")
      .select("id, organization_id, role_name, role_code, status, is_system_role, created_at")
      .order("created_at", { ascending: true });

    const selectedOrganizationId = (permission as any).tenantContext?.organizationId || "";
    // Platform Owners may use this page, but the tenant Roles directory must
    // never expose global control-plane roles or another organization's roles.
    const scopedQuery = query.eq("organization_id", selectedOrganizationId);
    const { data, error } = await scopedQuery;

    if (error) throw error;

    return NextResponse.json({ roles: data || [] });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load roles." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const permission = await authorize(request, "add");

    if ("response" in permission) {
      return permission.response;
    }

    const payload = await request.json().catch(() => ({}));
    const roleName = String(payload.role_name || "").trim().replace(/\s+/g, " ");
    const roleCode = String(payload.role_code || "").trim();

    if (!roleName) {
      return NextResponse.json(
        { error: "Role Name is required." },
        { status: 400 }
      );
    }

    if (!roleCode) {
      return NextResponse.json(
        { error: "Role Code is required." },
        { status: 400 }
      );
    }
    if (normalizeRoleName(roleName) === "platform owner" || roleCode.toLowerCase() === "platform_owner") {
      return NextResponse.json({ error: "Platform Owner is a protected system role and cannot be created." }, { status: 409 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

    if (!serviceRoleKey) {
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);
    // Platform owners may operate the admin UI on a tenant hostname. Keep a
    // role created from that tenant-scoped UI owned by the tenant so it can be
    // selected for that organization's users; only a host without tenant
    // context creates a global platform role.
    const organizationId = (permission as any).tenantContext?.organizationId || null;
    if (!organizationId) {
      return NextResponse.json({ error: "Tenant organization context is required." }, { status: 403 });
    }
    let duplicateQuery = supabase
      .from("roles")
      .select("id, role_name")
      .eq("status", "active");
    duplicateQuery = organizationId
      ? duplicateQuery.eq("organization_id", organizationId)
      : duplicateQuery.is("organization_id", null);
    const { data: existingRoles, error: existingRolesError } = await duplicateQuery;
    if (existingRolesError) throw existingRolesError;
    if (isDuplicateRoleName(roleName, existingRoles || [])) {
      return NextResponse.json({ error: "A role with this name already exists in this organization." }, { status: 409 });
    }
    const { data, error } = await supabase
      .from("roles")
      .insert({
        organization_id: organizationId,
        role_name: roleName,
        role_code: roleCode,
        status: "active",
        is_system_role: false,
      })
      .select("id")
      .single();

    if (error) throw error;

    try {
      await recordAuditEvent(supabase, permission.user, {
        moduleCode: "roles",
        entityType: "role",
        recordId: data.id,
        recordNumber: roleCode,
        action: "create",
        actionCategory: "security",
        activityLabel: "Created Role",
        description: `Created role ${roleName}.`,
        workflowStage: "Role Setup",
        newValues: {
          id: data.id,
          organization_id: organizationId,
          role_name: roleName,
          role_code: roleCode,
          status: "active",
          is_system_role: false,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] Role create audit failed", auditError);
    }

    return NextResponse.json({ role_id: data.id });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to create role." },
      { status: 500 }
    );
  }
}
