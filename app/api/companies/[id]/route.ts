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

async function assertPermission(
  request: Request,
  actionCode: "view" | "edit" | "delete",
  requestedOrganizationId?: string,
) {
  const shared = await requirePermission(request, "companies", actionCode, requestedOrganizationId);
  if ("response" in shared) {
    const body = await shared.response.clone().json().catch(() => ({}));
    return { error: body.error || "You do not have permission to access companies.", status: shared.response.status };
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
    return { error: "You do not have permission to manage companies.", status: 403 };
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
    permissionMap.get(`companies:${actionCode}`) === true;

  if (!allowed) {
    return { error: "You do not have permission to manage companies.", status: 403 };
  }

  return { user };
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const lookupAdmin = adminClient();
    const lookup = await lookupAdmin.from("companies").select("organization_id").eq("id", id).maybeSingle();
    if (lookup.error) throw lookup.error;
    const access = await assertPermission(request, "view", lookup.data?.organization_id || undefined);
    if ("error" in access) return NextResponse.json({ error: access.error }, { status: access.status });
    const admin = adminClient();
    const scope = await loadOrganizationScopeForUser(admin, access.user.id);
    let companyQuery = admin.from("companies").select("id, organization_id, company_name, company_code, status, created_at").eq("id", id);
    if (scope !== null) companyQuery = companyQuery.in("organization_id", scope);
    const { data: company, error: companyError } = await companyQuery.maybeSingle();
    if (companyError) throw companyError;
    if (!company) return NextResponse.json({ error: "Company was not found." }, { status: 404 });
    const [organization, sites, assignments] = await Promise.all([
      admin.from("organizations").select("id, name, code").eq("id", company.organization_id).maybeSingle(),
      admin.from("sites").select("id, site_name, site_code, status").eq("organization_id", company.organization_id).eq("company_id", id).order("site_name"),
      admin.from("user_access_assignments").select("user_id").eq("organization_id", company.organization_id).eq("company_id", id),
    ]);
    if (organization.error || sites.error || assignments.error) throw organization.error || sites.error || assignments.error;
    const userIds = Array.from(new Set((assignments.data || []).map((row: any) => row.user_id).filter(Boolean)));
    const profiles = userIds.length
      ? await admin.from("profiles").select("id, email, full_name, status").in("id", userIds)
      : { data: [], error: null };
    if (profiles.error) throw profiles.error;
    return NextResponse.json({ company, organization: organization.data, sites: sites.data || [], users: profiles.data || [] });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Could not load company." }, { status: 500 });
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

async function getIdsByColumn(
  supabase: ReturnType<typeof adminClient>,
  table: string,
  column: string,
  value: string
) {
  const { data, error } = await supabase
    .from(table)
    .select("id")
    .eq(column, value);

  if (error) throw error;

  return (data || []).map((row) => row.id).filter(Boolean);
}

async function getLinkedTransactionCount(
  supabase: ReturnType<typeof adminClient>,
  table: string,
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

async function getLinkedVendorCount(
  supabase: ReturnType<typeof adminClient>,
  workOrderIds: string[]
) {
  if (workOrderIds.length === 0) return 0;

  const { data, error } = await supabase
    .from("work_order_vendors")
    .select("vendor_id")
    .in("work_order_id", workOrderIds);

  if (error) throw error;

  return new Set((data || []).map((row) => row.vendor_id).filter(Boolean)).size;
}

async function getLinkedPaymentCount(
  supabase: ReturnType<typeof adminClient>,
  companyId: string,
  bankAccountIds: string[],
  workOrderIds: string[]
) {
  const paymentIds = new Set<string>();

  const queries = [
    supabase.from("payments").select("id").eq("company_id", companyId),
    bankAccountIds.length
      ? supabase
          .from("payments")
          .select("id")
          .in("company_bank_account_id", bankAccountIds)
      : Promise.resolve({ data: [], error: null }),
    workOrderIds.length
      ? supabase.from("payments").select("id").in("work_order_id", workOrderIds)
      : Promise.resolve({ data: [], error: null }),
  ];

  const results = await Promise.all(queries);

  for (const result of results) {
    if (result.error) throw result.error;
    (result.data || []).forEach((payment) => paymentIds.add(payment.id));
  }

  return paymentIds.size;
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const payload = await request.json().catch(() => ({}));
    const requestedOrganizationId = String(payload.organization_id || "").trim() || undefined;
    const access = await assertPermission(request, "edit", requestedOrganizationId);

    if ("error" in access) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const { id } = await params;
    const companyName = String(payload.company_name || "").trim();
    const companyCode = String(payload.company_code || "").trim().toUpperCase();
    const status = String(payload.status || "active").trim() || "active";

    if (!companyName) {
      return NextResponse.json(
        { error: "Company name is required." },
        { status: 400 }
      );
    }

    if (!companyCode) {
      return NextResponse.json(
        { error: "Company code is required." },
        { status: 400 }
      );
    }

    const supabase = adminClient();
    const organizationScope = await loadOrganizationScopeForUser(supabase, access.user.id);
    const { data: company, error: companyError } = await supabase
      .from("companies")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (companyError) throw companyError;

    if (!company) {
      return NextResponse.json({ error: "Company was not found." }, { status: 404 });
    }

    if (!isInOrganizationScope(organizationScope, company.organization_id)) {
      return NextResponse.json({ error: "Company was not found." }, { status: 404 });
    }

    const { error: updateError } = await supabase
      .from("companies")
      .update({
        company_name: companyName,
        company_code: companyCode,
        status,
      })
      .eq("id", id)
      .eq("organization_id", company.organization_id);

    if (updateError) throw updateError;

    try {
      await recordAuditEvent(supabase, access.user, {
        organizationId: company.organization_id,
        moduleCode: "companies",
        entityType: "company",
        recordId: id,
        recordNumber: companyCode,
        action: "update",
        actionCategory: "update",
        activityLabel: status !== company.status ? "Updated Company Status" : "Updated Company",
        description: `Updated company ${companyName}.`,
        workflowStage: status !== company.status ? "Status Change" : null,
        oldValues: company,
        newValues: {
          company_name: companyName,
          company_code: companyCode,
          status,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] Company update audit failed", auditError);
    }

    return NextResponse.json({ company_id: id });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to update company." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const payload = await request.json().catch(() => ({}));
    const requestedOrganizationId = String(payload.organization_id || "").trim() || undefined;
    const access = await assertPermission(request, "delete", requestedOrganizationId);

    if ("error" in access) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }

    const { id } = await params;
    const deletionReason = String(payload.deletion_reason || "").trim();
    const confirmationText = String(payload.confirmation_text || "").trim();

    if (confirmationText !== "DELETE" && deletionReason.length < 5) {
      return NextResponse.json(
        { error: "Enter a delete reason or type DELETE to confirm." },
        { status: 400 }
      );
    }

    const supabase = adminClient();
    const organizationScope = await loadOrganizationScopeForUser(supabase, access.user.id);
    const { data: company, error: companyError } = await supabase
      .from("companies")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (companyError) throw companyError;

    if (!company) {
      return NextResponse.json({ error: "Company was not found." }, { status: 404 });
    }

    if (requestedOrganizationId && company.organization_id !== requestedOrganizationId) {
      return NextResponse.json({ error: "Company was not found." }, { status: 404 });
    }

    if (!isInOrganizationScope(organizationScope, company.organization_id)) {
      return NextResponse.json({ error: "Company was not found." }, { status: 404 });
    }

    const [sites, workOrderIds, bankAccountIds] = await Promise.all([
      getDependencyCount(supabase, "sites", "company_id", id),
      getIdsByColumn(supabase, "work_orders", "company_id", id),
      getIdsByColumn(supabase, "company_bank_accounts", "company_id", id),
    ]);

    const [
      vendors,
      raBills,
      invoices,
      payments,
      debitNotes,
    ] = await Promise.all([
      getLinkedVendorCount(supabase, workOrderIds),
      getLinkedTransactionCount(supabase, "ra_bills", workOrderIds),
      getLinkedTransactionCount(supabase, "invoices", workOrderIds),
      getLinkedPaymentCount(supabase, id, bankAccountIds, workOrderIds),
      getLinkedTransactionCount(supabase, "debit_notes", workOrderIds),
    ]);

    const linkedCounts = {
      sites,
      work_orders: workOrderIds.length,
      vendors,
      company_bank_accounts: bankAccountIds.length,
      payments,
      invoices,
      debit_notes: debitNotes,
      ra_bills: raBills,
    };
    const hasLinkedRecords = Object.values(linkedCounts).some((count) => count > 0);

    if (hasLinkedRecords) {
      return NextResponse.json(
        {
          error: "Company cannot be deleted because it has linked records.",
          linked_counts: linkedCounts,
        },
        { status: 409 }
      );
    }

    const { error: deleteError } = await supabase
      .from("companies")
      .delete()
      .eq("id", id)
      .eq("organization_id", company.organization_id);

    if (deleteError) throw deleteError;

    try {
      await recordAuditEvent(supabase, access.user, {
        organizationId: company.organization_id,
        moduleCode: "companies",
        entityType: "company",
        recordId: company.id,
        recordNumber: company.company_code,
        action: "delete",
        actionCategory: "delete",
        activityLabel: "Deleted Company",
        description: `Deleted company ${company.company_name || company.company_code || company.id}.`,
        reason: deletionReason || confirmationText,
        oldValues: company,
        deleteSnapshot: {
          documentType: "Company",
          documentId: company.id,
          documentNumber: company.company_code,
          deletionReason: deletionReason || confirmationText || "Company deleted.",
          recordSnapshot: company,
        },
      }, request);
    } catch (auditError) {
      console.error("[Admin Audit] Company delete audit failed", auditError);
    }

    return NextResponse.json({ success: true, deleted: true, company_id: id });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to delete company." },
      { status: 500 }
    );
  }
}
