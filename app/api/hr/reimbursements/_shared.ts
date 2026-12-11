import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { ServerPermissionContext } from "@/lib/serverPermissions";
import { requirePermission } from "@/lib/serverPermissions";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";
import {
  applyOrganizationScope,
  isGlobalScope,
  isInOrganizationScope,
  loadActorOrganizationScope,
} from "@/lib/serverOrganizationScope";

export { isInOrganizationScope };

export const MODULE_CODE = "reimbursements";
export const DOCUMENT_BUCKET = "reimbursement-documents";

type TrustedReimbursementAuth = ServerPermissionContext & { __trustedOrganizationId?: string };

export async function requireReimbursementPermission(request: Request, action: string) {
  const auth = await requirePermission(request, MODULE_CODE, action);
  if ("response" in auth) return auth;
  const tenant = await resolveTenantContextForRequest(adminClient(), request, auth.user);
  if (!tenant) return { response: jsonError("Tenant context could not be verified.", 403) } as const;
  return Object.assign(auth, { __trustedOrganizationId: tenant.organizationId }) as TrustedReimbursementAuth;
}

function trustedOrganizationId(auth: ServerPermissionContext) {
  return (auth as TrustedReimbursementAuth).__trustedOrganizationId || null;
}

export type AdminClient = ReturnType<typeof adminClient>;

export function adminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!serviceRoleKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  }

  return createClient(supabaseUrl, serviceRoleKey);
}

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export function normalizeStatus(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

export function userName(auth: ServerPermissionContext) {
  return (
    auth.user.user_metadata?.full_name ||
    auth.user.user_metadata?.name ||
    auth.user.email ||
    "HR User"
  );
}

export function amountValue(value: unknown) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function calculateTotalAmount(amount: unknown, gstAmount: unknown) {
  return amountValue(amount) + amountValue(gstAmount);
}

export function withComputedAmounts<T extends Record<string, any>>(claim: T) {
  return {
    ...claim,
    amount: amountValue(claim.amount),
    gst_amount: amountValue(claim.gst_amount),
    total_amount: calculateTotalAmount(claim.amount, claim.gst_amount),
  };
}

export async function loadActorAssignments(admin: AdminClient, userId: string) {
  const { data, error } = await admin
    .from("user_access_assignments")
    .select("company_id, site_id")
    .eq("user_id", userId);

  if (error) throw error;

  return {
    companyIds: Array.from(
      new Set((data || []).map((row) => row.company_id).filter(Boolean))
    ) as string[],
    siteIds: Array.from(
      new Set((data || []).map((row) => row.site_id).filter(Boolean))
    ) as string[],
  };
}

export async function ensureEmployeeInScope(
  admin: AdminClient,
  auth: ServerPermissionContext,
  employeeId: string
) {
  const organizationScope = await loadActorOrganizationScope(admin, auth);
  let employeeQuery = admin
    .from("hr_employees")
    .select("id, organization_id, company_id, site_id, status")
    .eq("id", employeeId)
    .neq("status", "deleted");
  const trustedEmployeeOrganizationId = trustedOrganizationId(auth);
  if (trustedEmployeeOrganizationId) employeeQuery = employeeQuery.eq("organization_id", trustedEmployeeOrganizationId);
  const { data: employee, error } = await employeeQuery
    .maybeSingle();

  if (error) throw error;

  if (!employee) {
    return { error: "Selected employee was not found.", status: 404 } as const;
  }

  if (!isInOrganizationScope(organizationScope, employee.organization_id)) {
    return { error: "You do not have access to this organization.", status: 403 } as const;
  }

  if (!isGlobalScope(organizationScope)) {
    const assignments = await loadActorAssignments(admin, auth.user.id);

    if (assignments.siteIds.length > 0) {
      if (!employee.site_id || !assignments.siteIds.includes(employee.site_id)) {
        return { error: "Selected employee is not available for this user.", status: 403 } as const;
      }
    } else if (
      assignments.companyIds.length > 0 &&
      !assignments.companyIds.includes(employee.company_id)
    ) {
      return { error: "Selected employee is not available for this user.", status: 403 } as const;
    }
  }

  return { employee, organizationScope } as const;
}

export async function loadClaimForAccess(
  admin: AdminClient,
  auth: ServerPermissionContext,
  id: string
) {
  let claimQuery = admin
    .from("reimbursement_claims")
    .select("*")
    .eq("id", id)
    .neq("status", "deleted");
  const trustedClaimOrganizationId = trustedOrganizationId(auth);
  if (trustedClaimOrganizationId) claimQuery = claimQuery.eq("organization_id", trustedClaimOrganizationId);
  const { data: claim, error } = await claimQuery
    .maybeSingle();

  if (error) throw error;

  if (!claim) {
    return { error: "Reimbursement claim was not found.", status: 404 } as const;
  }

  const organizationScope = await loadActorOrganizationScope(admin, auth);

  if (!isInOrganizationScope(organizationScope, claim.organization_id)) {
    return { error: "You do not have access to this organization.", status: 403 } as const;
  }

  if (!isGlobalScope(organizationScope)) {
    const assignments = await loadActorAssignments(admin, auth.user.id);

    if (assignments.siteIds.length > 0) {
      if (!(claim.expense_site_id || claim.site_id) || !assignments.siteIds.includes(claim.expense_site_id || claim.site_id)) {
        return { error: "You do not have access to this reimbursement claim.", status: 403 } as const;
      }
    } else if (
      assignments.companyIds.length > 0 &&
      !assignments.companyIds.includes(claim.expense_company_id || claim.company_id)
    ) {
      return { error: "You do not have access to this reimbursement claim.", status: 403 } as const;
    }
  }

  return { claim, organizationScope } as const;
}

export async function scopedClaimsQuery(
  admin: AdminClient,
  auth: ServerPermissionContext
) {
  const organizationScope = await loadActorOrganizationScope(admin, auth);
  let query = admin
    .from("reimbursement_claims")
    .select("*")
    .neq("status", "deleted")
    .order("created_at", { ascending: false });

  const scopedQuery = applyOrganizationScope(query, organizationScope);
  if (!scopedQuery) {
    return { query: null, organizationScope } as const;
  }

  query = scopedQuery;

  const trustedOrg = trustedOrganizationId(auth);
  if (trustedOrg) query = query.eq("organization_id", trustedOrg);

  if (!isGlobalScope(organizationScope)) {
    const assignments = await loadActorAssignments(admin, auth.user.id);

    if (assignments.siteIds.length > 0) {
      query = query.in("expense_site_id", assignments.siteIds);
    } else if (assignments.companyIds.length > 0) {
      query = query.in("expense_company_id", assignments.companyIds);
    }
  }

  return { query, organizationScope } as const;
}

export async function ensureExpenseLocationInScope(
  admin: AdminClient,
  auth: ServerPermissionContext,
  organizationId: string,
  companyId: string,
  siteId: string
) {
  const organizationScope = await loadActorOrganizationScope(admin, auth);
  if (!isInOrganizationScope(organizationScope, organizationId)) return { error: "You do not have access to this organization.", status: 403 } as const;
  const [{ data: company, error: companyError }, { data: site, error: siteError }] = await Promise.all([
    admin.from("companies").select("id,organization_id,status").eq("id", companyId).maybeSingle(),
    admin.from("sites").select("id,organization_id,status").eq("id", siteId).maybeSingle(),
  ]);
  if (companyError) throw companyError;
  if (siteError) throw siteError;
  const trustedOrg = trustedOrganizationId(auth);
  if (!company || company.organization_id !== organizationId || company.status !== "active" || (trustedOrg && company.organization_id !== trustedOrg)) return { error: "Selected expense company is not available.", status: 403 } as const;
  if (!site || site.organization_id !== organizationId || site.status !== "active" || (trustedOrg && site.organization_id !== trustedOrg)) return { error: "Selected expense site is not available.", status: 403 } as const;
  if (!isGlobalScope(organizationScope)) {
    const { data: assignments, error } = await admin.from("user_access_assignments").select("organization_id,company_id,site_id").eq("user_id", auth.user.id).eq("organization_id", organizationId);
    if (error) throw error;
    if (!(assignments || []).some((assignment) => (!assignment.company_id || assignment.company_id === companyId) && (!assignment.site_id || assignment.site_id === siteId))) return { error: "You are not authorized to submit expenses for this company and site.", status: 403 } as const;
  }
  return { company, site, organizationScope } as const;
}

export async function insertStatusHistory(
  admin: AdminClient,
  auth: ServerPermissionContext,
  values: {
    organizationId: string;
    claimId: string;
    fromStatus?: string | null;
    toStatus: string;
    action: string;
    remarks?: string | null;
  }
) {
  const { error } = await admin.from("reimbursement_status_history").insert({
    organization_id: values.organizationId,
    reimbursement_claim_id: values.claimId,
    from_status: values.fromStatus || null,
    to_status: values.toStatus,
    action: values.action,
    remarks: values.remarks || null,
    changed_by: auth.user.id,
    changed_by_name: userName(auth),
    changed_by_email: auth.user.email || null,
  });

  if (error) throw error;
}

export function isEditableClaim(claim: Record<string, any>) {
  const status = normalizeStatus(claim.status);
  return status === "draft" || status === "rejected";
}

export function normalizeStoragePath(value: string | null | undefined) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (!raw.startsWith("http")) return raw.replace(/^\/+/, "");

  const marker = `/storage/v1/object/public/${DOCUMENT_BUCKET}/`;
  const markerIndex = raw.indexOf(marker);

  if (markerIndex >= 0) {
    return decodeURIComponent(raw.slice(markerIndex + marker.length));
  }

  return raw;
}

export function isOwnedReimbursementStoragePath(path: string, organizationId: string, claimId: string) {
  const normalized = normalizeStoragePath(path);
  return normalized.startsWith(`${organizationId}/${claimId}/`) && !normalized.includes("..") && !normalized.startsWith("/");
}
