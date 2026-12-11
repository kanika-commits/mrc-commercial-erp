import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { recordAuditEvent } from "@/lib/auditEvent";
import { requirePlatformOwner } from "@/lib/serverPlatform";
import { normalizeTrustedHost } from "@/lib/tenantHostname";
import { ensureOrganizationSuperAdminRoleAssignment } from "@/lib/organizationSuperAdminPermissions";

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function uniqueRows<T>(rows: T[], keyFor: (row: T) => string) {
  return Array.from(new Map(rows.map((row) => [keyFor(row), row])).values());
}

function loginUrlForHostname(request: Request, hostname: string) {
  const requestUrl = new URL(request.url);
  const isLocalHostname = hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "127.0.0.1";
  if (isLocalHostname) {
    const port = requestUrl.port || "3000";
    return `http://${hostname}:${port}/login`;
  }
  return `https://${hostname}/login`;
}

function isWorkspaceIdentifierConflict(error: any) {
  return error?.code === "23505" && /organization_domains_(hostname|slug)_unique/i.test(String(error?.message || error?.details || ""));
}

export async function POST(request: Request) {
  try {
    // Organization creation is a control-plane operation.  It must not depend
    // on the currently selected tenant's `organizations:add` entitlement.
    const permission = await requirePlatformOwner(request);

    if ("response" in permission) {
      return permission.response;
    }
    const body = await request.json();

    const {
      organization_name,
      organization_code,
      company_name,
      company_code,
      admin_name,
      admin_email,
      admin_password,
      hostname,
      slug,
      site_name,
      site_code,
      module_codes,
      primary_color,
      secondary_color,
      login_tagline,
    } = body;

    if (
      !organization_name ||
      !organization_code ||
      !company_name ||
      !company_code ||
      !admin_name ||
      !admin_email ||
      !admin_password
    ) {
      return NextResponse.json(
        { error: "All fields are required." },
        { status: 400 }
      );
    }

    // Organization creation must always use the transactional control-plane
    // RPC. The former legacy branch could create partial records before Auth
    // or later assignment failures and had no equivalent compensation path.
    if (!hostname || !slug) {
      return NextResponse.json({ error: "Hostname and slug are required to provision an organization safely." }, { status: 400 });
    }
    const hasControlPlaneOptions = true;
    let normalizedHostname: string | null = null;
    try {
      normalizedHostname = normalizeTrustedHost(hostname);
    } catch {
      return NextResponse.json({ error: "Hostname is malformed." }, { status: 400 });
    }

    if (module_codes !== undefined && (!Array.isArray(module_codes) || module_codes.some((value) => typeof value !== "string"))) {
      return NextResponse.json({ error: "module_codes must be an array of strings." }, { status: 400 });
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

    const orgCode = String(organization_code).trim();
    const companyCode = String(company_code).trim();
    const adminEmail = normalizeEmail(admin_email);

    if (hasControlPlaneOptions) {
      const { data: existingUsers, error: listUsersError } = await adminSupabase.auth.admin.listUsers();
      if (listUsersError) throw listUsersError;

      let user = existingUsers.users.find((item) => item.email?.toLowerCase() === adminEmail);
      const createdAuthUser = !user;
      if (!user) {
        const { data: authData, error: authError } = await adminSupabase.auth.admin.createUser({
          email: adminEmail,
          password: admin_password,
          email_confirm: true,
          user_metadata: { full_name: admin_name },
        });
        if (authError) throw authError;
        user = authData.user || undefined;
      }
      if (!user) throw new Error("Super Admin user was not created.");

      const { data: provisioned, error: provisionError } = await adminSupabase.rpc(
        "provision_organization_control_plane",
        {
          _actor_user_id: permission.user.id,
          _tenant_admin_user_id: user.id,
          _organization_name: String(organization_name).trim(),
          _organization_code: orgCode,
          _hostname: normalizedHostname,
          _slug: String(slug).trim().toLowerCase(),
          _company_name: String(company_name).trim(),
          _company_code: companyCode,
          _site_name: site_name ? String(site_name).trim() : null,
          _site_code: site_code ? String(site_code).trim() : null,
          _module_codes: Array.isArray(module_codes) ? module_codes.map((value: string) => value.trim()).filter(Boolean) : [],
          _primary_color: primary_color || null,
          _secondary_color: secondary_color || null,
          _login_tagline: login_tagline || null,
        },
      );
      if (provisionError) {
        if (createdAuthUser) await adminSupabase.auth.admin.deleteUser(user.id);
        throw provisionError;
      }

      await ensureOrganizationSuperAdminRoleAssignment(
        adminSupabase,
        provisioned.organization_id,
        user.id,
        provisioned.role_id,
      );

      try {
        await recordAuditEvent(adminSupabase, permission.user, {
          organizationId: provisioned.organization_id,
          moduleCode: "organizations",
          entityType: "organization",
          recordId: provisioned.organization_id,
          recordNumber: orgCode,
          action: "create",
          actionCategory: "create",
          activityLabel: "Created Organization",
          description: `Created organization ${organization_name}.`,
          newValues: provisioned,
        }, request);
      } catch (auditError) {
        console.error("[Admin Audit] Organization create audit failed", auditError);
      }

      return NextResponse.json({
        ...provisioned,
        login_url: loginUrlForHostname(request, normalizedHostname),
      });
    }

    let { data: organization, error: orgLookupError } = await adminSupabase
      .from("organizations")
      .select("id")
      .eq("code", orgCode)
      .maybeSingle();

    if (orgLookupError) throw orgLookupError;

    if (!organization) {
      const { data, error } = await adminSupabase
        .from("organizations")
        .insert({
          name: organization_name,
          code: orgCode,
          status: "active",
        })
        .select("id")
        .single();

      if (error) throw error;
      organization = data;
    }

    let { data: company, error: companyLookupError } = await adminSupabase
      .from("companies")
      .select("id")
      .eq("organization_id", organization.id)
      .eq("company_code", companyCode)
      .maybeSingle();

    if (companyLookupError) throw companyLookupError;

    if (!company) {
      const { data, error } = await adminSupabase
        .from("companies")
        .insert({
          organization_id: organization.id,
          company_name,
          company_code: companyCode,
          status: "active",
        })
        .select("id")
        .single();

      if (error) throw error;
      company = data;
    }

    const { data: existingUsers, error: listUsersError } =
      await adminSupabase.auth.admin.listUsers();

    if (listUsersError) throw listUsersError;

    let user = existingUsers.users.find(
      (item) => item.email?.toLowerCase() === adminEmail
    );

    if (!user) {
      const { data: authData, error: authError } =
        await adminSupabase.auth.admin.createUser({
          email: adminEmail,
          password: admin_password,
          email_confirm: true,
          user_metadata: {
            full_name: admin_name,
          },
        });

      if (authError) throw authError;
      user = authData.user || undefined;
    }

    if (!user) {
      throw new Error("Super Admin user was not created.");
    }

    const { error: profileError } = await adminSupabase
      .from("profiles")
      .upsert({
        id: user.id,
        email: adminEmail,
        full_name: admin_name,
        status: "active",
      });

    if (profileError) throw profileError;

    const { data: superAdminRole, error: roleError } = await adminSupabase
      .from("roles")
      .select("id")
      .eq("role_code", "super_admin")
      .single();

    if (roleError) throw roleError;

    const { data: existingRoles, error: existingRoleError } = await adminSupabase
      .from("user_roles")
      .select("id")
      .eq("user_id", user.id)
      .eq("role_id", superAdminRole.id);

    if (existingRoleError) throw existingRoleError;

    if ((existingRoles || []).length === 0) {
      const { error: userRoleError } = await adminSupabase
        .from("user_roles")
        .insert({
          user_id: user.id,
          role_id: superAdminRole.id,
        });

      if (userRoleError) throw userRoleError;
    }

    const accessRows = uniqueRows(
      [
        {
          user_id: user.id,
          organization_id: organization.id,
          company_id: null,
          site_id: null,
        },
        {
          user_id: user.id,
          organization_id: organization.id,
          company_id: company.id,
          site_id: null,
        },
      ],
      (row) => `${row.user_id}.${row.organization_id || ""}.${row.company_id || ""}.${row.site_id || ""}`
    );

    const { data: existingAccess, error: existingAccessError } =
      await adminSupabase
        .from("user_access_assignments")
        .select("organization_id, company_id, site_id")
        .eq("user_id", user.id);

    if (existingAccessError) throw existingAccessError;

    const existingAccessKeys = new Set(
      (existingAccess || []).map(
        (row) => `${row.organization_id || ""}.${row.company_id || ""}.${row.site_id || ""}`
      )
    );

    const newAccessRows = accessRows.filter(
      (row) =>
        !existingAccessKeys.has(
          `${row.organization_id || ""}.${row.company_id || ""}.${row.site_id || ""}`
        )
    );

    if (newAccessRows.length > 0) {
      const { error: accessError } = await adminSupabase
        .from("user_access_assignments")
        .insert(newAccessRows);

      if (accessError) throw accessError;
    }

    try {
      await recordAuditEvent(adminSupabase, permission.user, {
        organizationId: organization.id,
        moduleCode: "organizations",
        entityType: "organization",
        recordId: organization.id,
        recordNumber: orgCode,
        action: "create",
        actionCategory: "create",
        activityLabel: "Created Organization",
        description: `Created organization ${organization_name}.`,
        newValues: {
          organization_id: organization.id,
          organization_name,
          organization_code: orgCode,
          company_id: company.id,
          company_name,
          company_code: companyCode,
          admin_user_id: user.id,
          admin_name,
          admin_email: adminEmail,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] Organization create audit failed", auditError);
    }

    return NextResponse.json({
      organization_id: organization.id,
      company_id: company.id,
      user_id: user.id,
    });
  } catch (error: any) {
    if (isWorkspaceIdentifierConflict(error)) {
      return NextResponse.json(
        { error: "Workspace hostname or slug is already in use." },
        { status: 409 },
      );
    }
    return NextResponse.json(
      { error: error.message || "Failed to create organization." },
      { status: 500 }
    );
  }
}
