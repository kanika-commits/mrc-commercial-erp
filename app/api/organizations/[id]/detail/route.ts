import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { hasServerPermission, loadPermissionContext } from "@/lib/serverPermissions";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";

function adminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
}

function organizationScopeUnavailable(error: any) {
  return error?.code === "42703" || error?.code === "42P01";
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await loadPermissionContext(request);
    if ("response" in auth) return auth.response;
    const { id } = await params;
    const admin = adminClient();
    if (!auth.roleCodes.includes("platform_owner")) {
      if (!hasServerPermission(auth, "organizations", "view")) {
        return NextResponse.json({ error: "Organization administration access required." }, { status: 403 });
      }
      const tenant = await resolveTenantContextForRequest(admin, request, auth.user);
      if (!tenant || tenant.organizationId !== id) {
        return NextResponse.json({ error: "Organization was not found." }, { status: 404 });
      }
    }
    const { data: organization, error: organizationError } = await admin.from("organizations").select("id, name, code, status, created_at").eq("id", id).maybeSingle();
    if (organizationError) throw organizationError;
    if (!organization) return NextResponse.json({ error: "Organization was not found." }, { status: 404 });
    const { data: domains, error: domainsError } = await admin
      .from("organization_domains")
      .select("id, hostname, status, is_primary, verified_at")
      .eq("organization_id", id)
      .order("is_primary", { ascending: false })
      .order("hostname");
    if (domainsError) throw domainsError;
    let companiesQuery = admin.from("companies").select("id, company_name, company_code, status").eq("organization_id", id).order("company_name");
    const { data: companies, error: companiesError } = await companiesQuery;
    if (companiesError) throw companiesError;
    let accessQuery = admin.from("user_access_assignments").select("user_id, company_id, site_id").eq("organization_id", id);
    const { data: accessRows, error: accessError } = await accessQuery;
    if (accessError) throw accessError;
    const userIds = Array.from(new Set((accessRows || []).map((row: any) => row.user_id).filter(Boolean)));
    const { data: profileRows, error: profileError } = userIds.length ? await admin.from("profiles").select("id, email, full_name, status").in("id", userIds) : { data: [], error: null };
    if (profileError) throw profileError;
    let userRoleRows: any[] = [];
    let userRoleError: any = null;
    if (userIds.length) {
      const scopedRoles = await admin.from("user_roles").select("user_id, role_id, organization_id").in("user_id", userIds).eq("organization_id", id);
      if (organizationScopeUnavailable(scopedRoles.error)) {
        // Older installations have global user_roles rows without the
        // optional organization_id column. The users are already restricted
        // to this organization by user_access_assignments above, so retain
        // that scope while reading their legacy role rows.
        const legacyRoles = await admin.from("user_roles").select("user_id, role_id").in("user_id", userIds);
        userRoleRows = legacyRoles.data || [];
        userRoleError = legacyRoles.error;
      } else {
        userRoleRows = scopedRoles.data || [];
        userRoleError = scopedRoles.error;
      }
    }
    if (userRoleError) throw userRoleError;
    const roleIds = Array.from(new Set((userRoleRows || []).map((row: any) => row.role_id).filter(Boolean)));
    let roleRows: any[] = [];
    let roleError: any = null;
    if (roleIds.length) {
      const scopedRoles = await admin.from("roles").select("id, role_name, role_code, organization_id").in("id", roleIds).eq("organization_id", id);
      if (organizationScopeUnavailable(scopedRoles.error)) {
        const legacyRoles = await admin.from("roles").select("id, role_name, role_code").in("id", roleIds);
        roleRows = legacyRoles.data || [];
        roleError = legacyRoles.error;
      } else {
        roleRows = scopedRoles.data || [];
        roleError = scopedRoles.error;
      }
    }
    if (roleError) throw roleError;
    const rolesById = new Map((roleRows || []).map((role: any) => [role.id, role]));
    const rolesByUserId = new Map<string, string[]>();
    (userRoleRows || []).forEach((row: any) => { const role = rolesById.get(row.role_id); if (role) { const label = role.role_name || role.role_code; const existing = rolesByUserId.get(row.user_id) || []; if (!existing.includes(label)) rolesByUserId.set(row.user_id, [...existing, label]); } });
    return NextResponse.json({ organization, domains: domains || [], companies: companies || [], users: (profileRows || []).map((profile: any) => ({ ...profile, roles: rolesByUserId.get(profile.id) || [] })) });
  } catch {
    return NextResponse.json({ error: "Could not load the organization." }, { status: 500 });
  }
}
