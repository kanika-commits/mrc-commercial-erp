import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { recordAuditEvent } from "@/lib/auditEvent";
import { requirePermission } from "@/lib/serverPermissions";
import {
  canAccessTargetUser,
  loadActorOrganizationScope,
  validateSubmittedUserScope,
} from "@/lib/adminUserScope";
import {
  setUserEmployeeLink,
  validateEmployeeCanLinkToUser,
} from "@/app/api/admin/users/_employeeLinking";
import {
  assertDisposableUserProvisioningBoundary,
  recordDisposableUserRecords,
} from "@/lib/disposableHrLabourUserTracking.server";
import { startHrLabourTest } from "@/lib/disposableHrLabourCleanup.server";
import { previewTestControlsEnabled } from "@/lib/previewTestControls";

type RoleRow = {
  user_id: string;
  role_id: string;
  organization_id: string;
};

type AccessRow = {
  user_id: string;
  organization_id: string | null;
  company_id: string | null;
  site_id: string | null;
};

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function uniqueRows<T>(rows: T[], keyFor: (row: T) => string) {
  return Array.from(new Map(rows.map((row) => [keyFor(row), row])).values());
}

export async function POST(request: Request) {
  try {
    const permission = await requirePermission(request, "users", "add");

    if ("response" in permission) {
      return permission.response;
    }

    const body = await request.json();

    const {
      full_name,
      email,
      password,
      role_ids,
      organization_ids,
      company_ids,
      site_ids,
      linked_employee_id,
      disposable_run_id,
      disposable_organization_id,
    } = body;

    const disposableRunId = disposable_run_id ? String(disposable_run_id).trim() : null;
    const disposableOrganizationId = disposable_organization_id ? String(disposable_organization_id).trim() : null;
    if ((disposableRunId || disposableOrganizationId) && !previewTestControlsEnabled()) {
      return NextResponse.json({ error: "Clone Preview test controls are disabled in this environment." }, { status: 404 });
    }
    if (Boolean(disposableRunId) !== Boolean(disposableOrganizationId)) {
      return NextResponse.json({ error: "disposable_run_id and disposable_organization_id must be supplied together." }, { status: 400 });
    }
    if (!full_name || !email || !password) {
      return NextResponse.json(
        { error: "Name, email and password are required." },
        { status: 400 }
      );
    }

    if (!role_ids?.length) {
      return NextResponse.json(
        { error: "Select at least one role." },
        { status: 400 }
      );
    }

    if (!organization_ids?.length) {
      return NextResponse.json(
        { error: "Select at least one organization." },
        { status: 400 }
      );
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

    if (!serviceRoleKey) {
      return NextResponse.json(
        { error: "Missing SUPABASE_SERVICE_ROLE_KEY." },
        { status: 500 }
      );
    }

    const adminSupabase = createClient(supabaseUrl, serviceRoleKey);

    const { data: selectedRoles, error: selectedRolesError } = await adminSupabase
      .from("roles")
      .select("id, role_code, organization_id")
      .in("id", role_ids);

    if (selectedRolesError) throw selectedRolesError;

    if ((selectedRoles || []).some((role) => role.role_code === "platform_owner")) {
      return NextResponse.json(
        {
          error:
            "Platform Owner is a system identity and cannot be assigned through user management.",
        },
        { status: 403 }
      );
    }

    const requestedOrganizationIds = Array.from(new Set((organization_ids || []).map(String)));
    if (disposableOrganizationId && (requestedOrganizationIds.length !== 1 || requestedOrganizationIds[0] !== disposableOrganizationId)) {
      return NextResponse.json({ error: "Disposable provisioning must target exactly its named organization." }, { status: 400 });
    }
    const selectedRoleById = new Map((selectedRoles || []).map((role) => [role.id, role]));
    if ((selectedRoles || []).some((role) =>
      !role.organization_id || !requestedOrganizationIds.includes(role.organization_id)
    )) {
      return NextResponse.json({ error: "Only organization-owned roles may be assigned within the selected organization(s)." }, { status: 403 });
    }
    const roleRowsByOrganization = new Map<string, RoleRow>();
    for (const roleId of role_ids as string[]) {
      const role = selectedRoleById.get(roleId);
      if (!role?.organization_id || !requestedOrganizationIds.includes(role.organization_id)) {
        return NextResponse.json(
          { error: "Select an active organization-owned role for each organization." },
          { status: 400 },
        );
      }
      roleRowsByOrganization.set(role.organization_id, {
        user_id: "",
        role_id: role.id,
        organization_id: role.organization_id,
      });
    }
    if (roleRowsByOrganization.size !== requestedOrganizationIds.length) {
      return NextResponse.json(
        { error: "Select an organization-owned role for every selected organization." },
        { status: 400 },
      );
    }

    const actorOrganizationIds = await loadActorOrganizationScope(
      adminSupabase,
      permission
    );
    const scopeValidation = await validateSubmittedUserScope(
      adminSupabase,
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

    const normalizedEmail = normalizeEmail(email);

    const { data: existingUsers, error: listUsersError } =
      await adminSupabase.auth.admin.listUsers();

    if (listUsersError) throw listUsersError;

    let user = existingUsers.users.find(
      (item) => item.email?.toLowerCase() === normalizedEmail
    );

    if (
      user &&
      !(await canAccessTargetUser(adminSupabase, actorOrganizationIds, user.id))
    ) {
      return NextResponse.json(
        { error: "You do not have permission to manage this existing user." },
        { status: 403 }
      );
    }

    if (!user) {
      const { data: authData, error: authError } =
        await adminSupabase.auth.admin.createUser({
          email: normalizedEmail,
          password,
          email_confirm: true,
          user_metadata: {
            full_name,
          },
        });

      if (authError) throw authError;
      user = authData.user || undefined;
    }

    if (!user) {
      throw new Error("User was not created.");
    }

    if (disposableRunId && disposableOrganizationId) {
      await assertDisposableUserProvisioningBoundary(adminSupabase, {
        runId: disposableRunId,
        organizationId: disposableOrganizationId,
        authUserId: user.id,
      });
    }

    const { error: profileError } = await adminSupabase
      .from("profiles")
      .upsert({
        id: user.id,
        email: normalizedEmail,
        full_name,
        status: "active",
      });

    if (profileError) throw profileError;
    const profileData = { id: user.id };

    // Hostname tenant resolution requires an active organization membership in
    // addition to role and access-assignment rows. Keep this idempotent so
    // retries cannot create duplicate memberships for the same user/org.
    const membershipRows = uniqueRows<{
      organization_id: string;
      user_id: string;
      membership_status: string;
      membership_type: string;
      is_primary: boolean;
      joined_at: string;
      invited_by: string;
    }>(
      (organization_ids || []).map((organizationId: string, index: number) => ({
        organization_id: organizationId,
        user_id: user.id,
        membership_status: "active",
        membership_type: "member",
        is_primary: index === 0,
        joined_at: new Date().toISOString(),
        invited_by: permission.user.id,
      })),
      (row) => `${row.organization_id}.${row.user_id}`,
    );

    const { data: membershipData, error: membershipError } = await adminSupabase
      .from("organization_memberships")
      .upsert(membershipRows, { onConflict: "organization_id,user_id" })
      .select("id,organization_id,user_id");
    if (membershipError) throw membershipError;

    await adminSupabase.from("user_roles").delete().eq("user_id", user.id);

    const roleRows = uniqueRows<RoleRow>(
      Array.from(roleRowsByOrganization.values()).map((row) => ({ ...row, user_id: user.id })),
      (row) => `${row.user_id}.${row.role_id}.${row.organization_id}`
    );

    const { data: roleData, error: roleError } = await adminSupabase
      .from("user_roles")
      .insert(roleRows)
      .select("id,organization_id,user_id");

    if (roleError) throw roleError;

    const { data: siteData, error: siteError } = (site_ids || []).length
      ? await adminSupabase
          .from("sites")
          .select("id, company_id, organization_id")
          .in("id", site_ids || [])
      : { data: [], error: null };

    if (siteError) throw siteError;

    const companyIds = Array.from(
      new Set([
        ...(company_ids || []),
        ...(siteData || []).map((site) => site.company_id).filter(Boolean),
      ])
    );

    const { data: companyData, error: companyError } = companyIds.length
      ? await adminSupabase
          .from("companies")
          .select("id, organization_id")
          .in("id", companyIds)
      : { data: [], error: null };

    if (companyError) throw companyError;

    const companyById = new Map((companyData || []).map((item) => [item.id, item]));
    const siteById = new Map((siteData || []).map((item) => [item.id, item]));

    const accessRows: AccessRow[] = [];

    (organization_ids || []).forEach((orgId: string) => {
      accessRows.push({
        user_id: user.id,
        organization_id: orgId,
        company_id: null,
        site_id: null,
      });
    });

    (company_ids || []).forEach((companyId: string) => {
      const company = companyById.get(companyId);

      accessRows.push({
        user_id: user.id,
        organization_id: company?.organization_id || null,
        company_id: companyId,
        site_id: null,
      });
    });

    (site_ids || []).forEach((siteId: string) => {
      const site = siteById.get(siteId);
      const company = site ? companyById.get(site.company_id) : null;
      const fallbackOrganizationId =
        company?.organization_id || organization_ids?.[0] || null;

      accessRows.push({
        user_id: user.id,
        organization_id: fallbackOrganizationId,
        company_id: site?.company_id || null,
        site_id: siteId,
      });
    });

    const uniqueAccessRows = uniqueRows<AccessRow>(
      accessRows,
      (row) => `${row.user_id}.${row.organization_id || ""}.${row.company_id || ""}.${row.site_id || ""}`
    );

    await adminSupabase
      .from("user_access_assignments")
      .delete()
      .eq("user_id", user.id);

    if (uniqueAccessRows.length > 0) {
      const { data: accessData, error: accessError } = await adminSupabase
        .from("user_access_assignments")
        .insert(uniqueAccessRows)
        .select("id,organization_id,user_id");

      if (accessError) throw accessError;

      if (disposableRunId && disposableOrganizationId) {
        await startHrLabourTest(
          adminSupabase,
          disposableOrganizationId,
          disposableRunId,
          user.id,
        );
        await recordDisposableUserRecords(adminSupabase, {
          runId: disposableRunId,
          organizationId: disposableOrganizationId,
          authUserId: user.id,
          records: [
            { resourceType: "profile", rowId: profileData.id, createdByRun: true, existedBefore: false },
            ...(membershipData || []).filter((row) => row.organization_id === disposableOrganizationId).map((row) => ({ resourceType: "membership" as const, rowId: row.id, createdByRun: true, existedBefore: false })),
            ...(roleData || []).filter((row) => row.organization_id === disposableOrganizationId).map((row) => ({ resourceType: "role_link" as const, rowId: row.id, createdByRun: true, existedBefore: false })),
            ...(accessData || []).filter((row) => row.organization_id === disposableOrganizationId).map((row) => ({ resourceType: "access_assignment" as const, rowId: row.id, createdByRun: true, existedBefore: false })),
          ],
        });
      }
    }

    let savedLink: { linked_employee_id: string | null } = { linked_employee_id: null };
    if (linked_employee_id) {
      const employeeValidation = await validateEmployeeCanLinkToUser(adminSupabase, {
        employeeId: linked_employee_id,
        userId: user.id,
        actorOrganizationIds,
      });
      if ("error" in employeeValidation) {
        return NextResponse.json(
          { error: employeeValidation.error },
          { status: employeeValidation.status }
        );
      }

      const linkResult = await setUserEmployeeLink(adminSupabase, request, permission, {
        userId: user.id,
        employeeId: linked_employee_id,
        actorOrganizationIds,
        requireEmployee: true,
      });
      if ("error" in linkResult) {
        return NextResponse.json(
          { error: linkResult.error },
          { status: linkResult.status }
        );
      }
      savedLink = linkResult as { linked_employee_id: string | null };
    }

    try {
      await recordAuditEvent(adminSupabase, permission.user, {
        organizationId: organization_ids?.[0] || null,
        moduleCode: "users",
        entityType: "user",
        recordId: user.id,
        recordNumber: normalizedEmail,
        action: "create",
        actionCategory: "security",
        activityLabel: "Created User",
        description: `Created ERP user ${full_name}.`,
        workflowStage: "User Access",
        newValues: {
          user_id: user.id,
          full_name,
          email: normalizedEmail,
          role_ids,
          organization_ids,
          company_ids,
          site_ids,
          linked_employee_id: savedLink.linked_employee_id,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] User create audit failed", auditError);
    }

    return NextResponse.json({
      user_id: user.id,
      linked_employee_id: savedLink.linked_employee_id,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to create user." },
      { status: 500 }
    );
  }
}
