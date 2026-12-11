import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { recordAuditEvent } from "@/lib/auditEvent";
import { requirePermission } from "@/lib/serverPermissions";
import {
  isInOrganizationScope,
  loadOrganizationScopeForUser,
} from "@/lib/serverOrganizationScope";

function adminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

async function assertSitePermission(request: Request, actionCode: "view" | "edit" | "delete") {
  const shared = await requirePermission(request, "sites", actionCode);
  if ("response" in shared) {
    const body = await shared.response.clone().json().catch(() => ({}));
    return { error: body.error || "You do not have permission to access sites.", status: shared.response.status };
  }
  if (!shared.user) return { error: "User not found.", status: 401 };
  return { user: shared.user! };

  // Kept below as historical context for the prior route-local permission
  // implementation; the shared check above is now authoritative so detail
  // routes receive trusted-host and organization-module enforcement too.
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const token = request.headers.get("authorization")?.replace("Bearer ", "");

  if (!token) {
    return { error: "Missing auth token.", status: 401 };
  }

  const authClient = createClient(supabaseUrl, anonKey);
  const admin = createClient(supabaseUrl, serviceRoleKey);

  const {
    data: { user: rawUser },
    error: userError,
  } = await authClient.auth.getUser(token);

  if (userError) throw userError;

  const user = rawUser!;
  if (!user) {
    return { error: "User not found.", status: 401 };
  }

  const { data: userRoles, error: userRolesError } = await admin
    .from("user_roles")
    .select("role_id")
    .eq("user_id", user.id);

  if (userRolesError) throw userRolesError;

  const roleIds = (userRoles || []).map((row) => row.role_id).filter(Boolean);

  if (roleIds.length === 0) {
    return {
      error: `You do not have permission to ${actionCode} sites.`,
      status: 403,
    };
  }

  const { data: roles, error: rolesError } = await admin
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
    admin
      .from("role_permissions")
      .select("module_code, action_code, allowed")
      .in("role_id", roleIds),
    admin
      .from("user_permissions")
      .select("module_code, action_code, allowed")
      .eq("user_id", user.id),
  ]);

  if (rolePermissionError) throw rolePermissionError;
  if (userPermissionError) throw userPermissionError;

  const permissionMap = new Map<string, boolean>();

  [...(rolePermissions || []), ...(userPermissions || [])].forEach((permission) => {
    permissionMap.set(
      `${permission.module_code}:${permission.action_code}`,
      permission.allowed === true
    );
  });

  const allowed =
    permissionMap.get("*:*") === true ||
    permissionMap.get(`sites:${actionCode}`) === true;

  if (!allowed) {
    return {
      error: `You do not have permission to ${actionCode} sites.`,
      status: 403,
    };
  }

  return { user };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const access = await assertSitePermission(request, "view");
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
    const { id } = await params;
    const admin = adminClient();
    const scope = await loadOrganizationScopeForUser(admin, access.user.id);
    let siteQuery = admin.from("sites").select("id, organization_id, company_id, site_name, site_code, location, state, status, created_at").eq("id", id);
    if (scope !== null) siteQuery = siteQuery.in("organization_id", scope);
    const { data: site, error: siteError } = await siteQuery.maybeSingle();
    if (siteError) throw siteError;
    if (!site) return NextResponse.json({ error: "Site was not found." }, { status: 404 });
    const [company, workOrdersResult] = await Promise.all([
      admin.from("companies").select("id, company_name, company_code").eq("id", site.company_id).eq("organization_id", site.organization_id).maybeSingle(),
      admin.from("work_orders").select("id, wo_number, company_id, wo_value, status, approval_status").eq("site_id", id).eq("organization_id", site.organization_id).order("created_at", { ascending: false }),
    ]);
    if (company.error) throw company.error;
    if (workOrdersResult.error && !["42P01", "PGRST205"].includes(workOrdersResult.error.code || "")) throw workOrdersResult.error;
    return NextResponse.json({ site, company: company.data, workOrders: workOrdersResult.error ? [] : (workOrdersResult.data || []) });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Could not load site." }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const access = await assertSitePermission(request, "edit");

    if ("error" in access) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const { id } = await params;
    const payload = await request.json();
    const siteName = String(payload.site_name || "").trim();
    const siteCode = String(payload.site_code || "").trim().toUpperCase();
    const location = payload.location ? String(payload.location).trim() : null;
    const state = payload.state ? String(payload.state).trim() : null;
    const status = String(payload.status || "active").trim() || "active";

    if (!siteName) {
      return NextResponse.json({ error: "Site name is required." }, { status: 400 });
    }

    if (!siteCode) {
      return NextResponse.json({ error: "Site code is required." }, { status: 400 });
    }

    const supabase = adminClient();
    const organizationScope = await loadOrganizationScopeForUser(supabase, access.user.id);
    const { data: site, error: siteError } = await supabase
      .from("sites")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (siteError) throw siteError;

    if (!site) {
      return NextResponse.json({ error: "Site was not found." }, { status: 404 });
    }

    if (!isInOrganizationScope(organizationScope, site.organization_id)) {
      return NextResponse.json({ error: "Site was not found." }, { status: 404 });
    }

    const { error: updateError } = await supabase
      .from("sites")
      .update({
        site_name: siteName,
        site_code: siteCode,
        location,
        state,
        status,
      })
      .eq("id", id)
      .eq("organization_id", site.organization_id);

    if (updateError) throw updateError;

    try {
      await recordAuditEvent(supabase, access.user, {
        organizationId: site.organization_id,
        companyId: site.company_id,
        moduleCode: "sites",
        entityType: "site",
        recordId: id,
        recordNumber: siteCode,
        action: "update",
        actionCategory: "update",
        activityLabel: status !== site.status ? "Updated Site Status" : "Updated Site",
        description: `Updated site ${siteName}.`,
        workflowStage: status !== site.status ? "Status Change" : null,
        oldValues: site,
        newValues: {
          site_name: siteName,
          site_code: siteCode,
          location,
          state,
          status,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] Site update audit failed", auditError);
    }

    return NextResponse.json({ site_id: id });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to update site." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const access = await assertSitePermission(request, "edit");

    if ("error" in access) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const { id } = await params;
    const payload = await request.json().catch(() => ({}));
    const status = String(payload.status || "").trim().toLowerCase();

    if (status !== "active" && status !== "inactive") {
      return NextResponse.json(
        { error: "Site status must be active or inactive." },
        { status: 400 }
      );
    }

    const supabase = adminClient();
    const organizationScope = await loadOrganizationScopeForUser(supabase, access.user.id);
    const { data: site, error: siteError } = await supabase
      .from("sites")
      .select("id, organization_id, company_id, site_name, site_code, status")
      .eq("id", id)
      .maybeSingle();

    if (siteError) throw siteError;

    if (!site || !isInOrganizationScope(organizationScope, site.organization_id)) {
      return NextResponse.json({ error: "Site was not found." }, { status: 404 });
    }

    if (String(site.status || "active").toLowerCase() === status) {
      return NextResponse.json({ site_id: id, status, changed: false });
    }

    const { error: updateError } = await supabase
      .from("sites")
      .update({ status })
      .eq("id", id)
      .eq("organization_id", site.organization_id);

    if (updateError) throw updateError;

    try {
      await recordAuditEvent(supabase, access.user, {
        organizationId: site.organization_id,
        companyId: site.company_id,
        moduleCode: "sites",
        entityType: "site",
        recordId: id,
        recordNumber: site.site_code,
        action: status === "inactive" ? "deactivate" : "activate",
        actionCategory: "update",
        activityLabel: status === "inactive" ? "Deactivated Site" : "Reactivated Site",
        description: `${status === "inactive" ? "Deactivated" : "Reactivated"} site ${site.site_name}. Linked history and assignments were preserved.`,
        workflowStage: "Status Change",
        oldValues: site,
        newValues: { status },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] Site status audit failed", auditError);
    }

    return NextResponse.json({ site_id: id, status, changed: true });
  } catch (error) {
    return NextResponse.json(
      { error: "Failed to update site status." },
      { status: 500 }
    );
  }
}

async function getDependencyCount(
  supabase: ReturnType<typeof adminClient>,
  table: string,
  column: string,
  value: string
) {
  const { count, error } = await supabase
    .from(table)
    .select("id", { count: "exact", head: true })
    .eq(column, value);

  if (error) throw error;
  return count || 0;
}

async function getWorkOrderChildCount(
  supabase: ReturnType<typeof adminClient>,
  table: "ra_bills" | "invoices" | "payments" | "debit_notes",
  workOrderIds: string[]
) {
  if (workOrderIds.length === 0) return 0;

  const { count, error } = await supabase
    .from(table)
    .select("id", { count: "exact", head: true })
    .in("work_order_id", workOrderIds);

  if (error) throw error;
  return count || 0;
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const access = await assertSitePermission(request, "delete");

    if ("error" in access) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const { id } = await params;
    const supabase = adminClient();
    const organizationScope = await loadOrganizationScopeForUser(supabase, access.user.id);

    const { data: site, error: siteError } = await supabase
      .from("sites")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (siteError) throw siteError;

    if (!site) {
      return NextResponse.json({ error: "Site was not found." }, { status: 404 });
    }

    if (!isInOrganizationScope(organizationScope, site.organization_id)) {
      return NextResponse.json({ error: "Site was not found." }, { status: 404 });
    }

    const { data: linkedWorkOrders, error: linkedWorkOrdersError } = await supabase
      .from("work_orders")
      .select("id")
      .eq("site_id", id);

    if (linkedWorkOrdersError) throw linkedWorkOrdersError;

    const workOrderIds = (linkedWorkOrders || [])
      .map((workOrder) => workOrder.id)
      .filter(Boolean);

    const [
      workOrderCount,
      raBillCount,
      invoiceCount,
      paymentCount,
      debitNoteCount,
    ] = await Promise.all([
      getDependencyCount(supabase, "work_orders", "site_id", id),
      getWorkOrderChildCount(supabase, "ra_bills", workOrderIds),
      getWorkOrderChildCount(supabase, "invoices", workOrderIds),
      getWorkOrderChildCount(supabase, "payments", workOrderIds),
      getWorkOrderChildCount(supabase, "debit_notes", workOrderIds),
    ]);

    const dependencyCounts = {
      work_orders: workOrderCount,
      ra_bills: raBillCount,
      invoices: invoiceCount,
      payments: paymentCount,
      debit_notes: debitNoteCount,
    };
    const blockers = Object.entries(dependencyCounts).filter(
      ([, count]) => count > 0
    );

    if (blockers.length > 0) {
      const details = blockers
        .map(([key, count]) => {
          const labels: Record<string, string> = {
            work_orders: "Work Orders",
            ra_bills: "RA Bills",
            invoices: "Invoices",
            payments: "Payments",
            debit_notes: "Debit Notes",
          };

          return `${count} ${labels[key] || key}`;
        })
        .join(", ");

      return NextResponse.json(
        {
          error: `Cannot delete site. Used in ${details}.`,
          dependencies: dependencyCounts,
        },
        { status: 409 }
      );
    }

    const { error: deleteError } = await supabase
      .from("sites")
      .delete()
      .eq("id", id)
      .eq("organization_id", site.organization_id);

    if (deleteError) throw deleteError;

    try {
      await recordAuditEvent(supabase, access.user, {
        organizationId: site.organization_id,
        companyId: site.company_id,
        moduleCode: "sites",
        entityType: "site",
        recordId: site.id,
        recordNumber: site.site_code,
        action: "delete",
        actionCategory: "delete",
        activityLabel: "Deleted Site",
        description: `Deleted site ${site.site_name || site.site_code || site.id}.`,
        oldValues: site,
        deleteSnapshot: {
          documentType: "Site",
          documentId: site.id,
          documentNumber: site.site_code,
          deletionReason: "Site deleted.",
          recordSnapshot: site,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] Site delete audit failed", auditError);
    }

    return NextResponse.json({ site_id: id, deleted: true });
  } catch (error: any) {
    if (error?.code === "23503") {
      return NextResponse.json(
        {
          error: "This site cannot be deleted because linked records still reference it. Deactivate it instead to preserve history and assignments.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { error: "Failed to delete site." },
      { status: 500 }
    );
  }
}
