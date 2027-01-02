import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { sortCompanies } from "@/lib/companyOrdering";
import { effectiveOrganizationAccessStatus } from "@/lib/adminUserAccessStatus";
import { requirePermission } from "@/lib/serverPermissions";
import {
  loadActorOrganizationScope,
  loadVisibleUserIds,
} from "@/lib/adminUserScope";
import {
  isGlobalScope,
  resolveActiveOrganizationSelection,
  resolveTrustedHostOrganization,
} from "@/lib/serverOrganizationScope";

function adminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

export async function GET(request: Request) {
  try {
    const permission = await requirePermission(request, "users", "view");

    if ("response" in permission) {
      return permission.response;
    }

    const supabase = adminClient();
    const actorOrganizationIds = await loadActorOrganizationScope(
      supabase,
      permission
    );
    let requestedOrganizationId = new URL(request.url).searchParams.get("organization_id");
    if (!requestedOrganizationId && isGlobalScope(actorOrganizationIds)) {
      requestedOrganizationId = await resolveTrustedHostOrganization(supabase, request);
      if (!requestedOrganizationId && process.env.NODE_ENV === "development" && ["localhost", "mrc.sitqubelocal.com"].includes(new URL(request.url).hostname)) {
        requestedOrganizationId = process.env.SITEQUBE_LOCAL_TENANT_ORGANIZATION_ID || null;
        if (!requestedOrganizationId && process.env.SITEQUBE_DEV_TENANT_CODE) {
          const localOrganization = await supabase.from("organizations").select("id").eq("code", process.env.SITEQUBE_DEV_TENANT_CODE).eq("status", "active").maybeSingle();
          if (localOrganization.error) throw localOrganization.error;
          requestedOrganizationId = localOrganization.data?.id || null;
        }
      }
    }
    if (isGlobalScope(actorOrganizationIds) && !requestedOrganizationId) {
      return NextResponse.json({ error: "An organization selection is required." }, { status: 400 });
    }
    const selectedOrganizationId = requestedOrganizationId
      ? await resolveActiveOrganizationSelection(
          supabase,
          actorOrganizationIds,
          requestedOrganizationId,
        )
      : null;
    if (requestedOrganizationId && !selectedOrganizationId) {
      return NextResponse.json({ error: "Organization was not found." }, { status: 404 });
    }
    const visibleScope = selectedOrganizationId
      ? [selectedOrganizationId]
      : actorOrganizationIds;
    const visibleUserIds = await loadVisibleUserIds(supabase, visibleScope);

    if (visibleUserIds?.length === 0) {
      return NextResponse.json({
        profiles: [],
        roles: [],
        userRoles: [],
        accessRows: [],
        organizations: [],
        companies: [],
        sites: [],
      });
    }

    const profilesQuery = supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false });
    const userRolesQuery = supabase.from("user_roles").select("id, user_id, role_id");
    const accessRowsQuery = supabase
      .from("user_access_assignments")
      .select("user_id, organization_id, company_id, site_id");
    const membershipsQuery = supabase
      .from("organization_memberships")
      .select("user_id, organization_id, membership_status");
    const linkedEmployeeQuery = supabase.from("hr_employees").select("user_id, organization_id, status").not("user_id", "is", null);
    const organizationsQuery = supabase.from("organizations").select("id, name, code");
    const companiesQuery = supabase
      .from("companies")
      .select("id, organization_id, company_name, company_code");
    const sitesQuery = supabase
      .from("sites")
      .select("id, organization_id, site_name, site_code");

    const scopedProfilesQuery = visibleUserIds
      ? profilesQuery.in("id", visibleUserIds)
      : profilesQuery;
    const scopedUserRolesQuery = visibleUserIds
      ? userRolesQuery.in("user_id", visibleUserIds)
      : userRolesQuery;
    const scopedAccessRowsQuery = visibleUserIds
      ? accessRowsQuery.in("user_id", visibleUserIds)
      : accessRowsQuery;
    const scopedAccessRowsByOrganizationQuery = visibleScope
      ? scopedAccessRowsQuery.in("organization_id", visibleScope)
      : scopedAccessRowsQuery;
    const scopedMembershipsQuery = visibleUserIds
      ? membershipsQuery.in("user_id", visibleUserIds)
      : membershipsQuery;
    const scopedMembershipsByOrganizationQuery = visibleScope
      ? scopedMembershipsQuery.in("organization_id", visibleScope)
      : scopedMembershipsQuery;
    const scopedOrganizationsQuery = visibleScope
      ? organizationsQuery.in("id", visibleScope)
      : organizationsQuery;
    const scopedCompaniesQuery = visibleScope
      ? companiesQuery.in("organization_id", visibleScope)
      : companiesQuery;
    const scopedSitesQuery = visibleScope
      ? sitesQuery.in("organization_id", visibleScope)
      : sitesQuery;
    const rolesQuery = supabase
      .from("roles")
      .select("id, role_name, role_code, status, is_system_role, created_at")
      .order("role_name");

    const [
      profiles,
      roles,
      userRoles,
      accessRows,
      memberships,
      organizations,
      companies,
      sites,
      linkedEmployees,
    ] = await Promise.all([
      scopedProfilesQuery,
      rolesQuery,
      scopedUserRolesQuery,
      scopedAccessRowsByOrganizationQuery,
      scopedMembershipsByOrganizationQuery,
      scopedOrganizationsQuery,
      scopedCompaniesQuery,
      scopedSitesQuery,
      visibleScope ? linkedEmployeeQuery.in("organization_id", visibleScope) : linkedEmployeeQuery,
    ]);

    for (const result of [
      profiles,
      roles,
      userRoles,
      accessRows,
      memberships,
      organizations,
      companies,
      sites,
      linkedEmployees,
    ]) {
      if (result.error) throw result.error;
    }

    const visibleRoles = (roles.data || []).filter((role: any) => role.role_code !== "platform_owner");
    const linkedEmployeeStatuses = (linkedEmployees.data || []).map((row: any) => ({
      user_id: row.user_id,
      organization_id: row.organization_id,
      employee_status: row.status,
    }));
    const effectiveStatuses = Object.fromEntries((profiles.data || []).map((profile: any) => [
      profile.id,
      effectiveOrganizationAccessStatus(memberships.data || [], profile.id, linkedEmployeeStatuses),
    ]));

    return NextResponse.json({
      profiles: (profiles.data || []).map((profile: any) => ({
        ...profile,
        effectiveStatus: effectiveStatuses[profile.id],
      })),
      roles: visibleRoles,
      userRoles: userRoles.data || [],
      accessRows: accessRows.data || [],
      memberships: memberships.data || [],
      effectiveStatuses,
      organizations: organizations.data || [],
      companies: sortCompanies(companies.data || []),
      sites: sites.data || [],
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load admin users." },
      { status: 500 }
    );
  }
}
