import { NextResponse } from "next/server";
import { requireExactPermission } from "@/lib/serverPermissions";
import { adminClient } from "@/lib/serverProcurementAccess";
import { applyOrganizationScope, isInOrganizationScope, loadActorOrganizationScope } from "@/lib/serverOrganizationScope";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";

export async function loadAuthorizedWorkOrderDraft(request: Request, id: string) {
  const auth = await requireExactPermission(request, "work_order_forms", "edit");
  if ("response" in auth) return { response: auth.response } as const;
  const admin = adminClient();
  const tenant = await resolveTenantContextForRequest(admin, request, auth.user);
  if (!tenant) return { response: NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 }) } as const;
  if (!tenant.organizationId) return { response: NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 }) } as const;
  const scope = [tenant.organizationId];
  let query: any = admin.from("work_orders").select("*").eq("id", id).in("approval_status", ["draft", "sent_back"]).not("creation_request_id", "is", null);
  query = query.eq("organization_id", tenant.organizationId);
  if (!query) return { response: NextResponse.json({ error: "Work Order draft was not found." }, { status: 404 }) } as const;
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  if (!data || !isInOrganizationScope(scope, data.organization_id)) return { response: NextResponse.json({ error: "Work Order draft was not found." }, { status: 404 }) } as const;
  const [companyResult, siteResult] = await Promise.all([
    admin.from("companies").select("id,organization_id,status").eq("id", data.company_id).maybeSingle(),
    admin.from("sites").select("id,organization_id,company_id,status").eq("id", data.site_id).maybeSingle(),
  ]);
  if (companyResult.error) throw companyResult.error;
  if (siteResult.error) throw siteResult.error;
  const company = companyResult.data;
  const site = siteResult.data;
  // A tenant-bound Platform Owner may work on drafts without a company/site
  // assignment, but only after the draft's own company and site are proven to
  // be active and inside the trusted tenant. This never grants cross-tenant access.
  const tenantPlatformOwner = tenant.scope === "organization" && tenant.isPlatformOwner === true && auth.roleCodes.includes("platform_owner");
  if (!company || !site || company.status !== "active" || site.status !== "active" || company.organization_id !== tenant.organizationId || site.organization_id !== tenant.organizationId || (site.company_id && site.company_id !== company.id)) {
    return { response: NextResponse.json({ error: "Work Order draft is outside the active tenant company/site scope." }, { status: 403 }) } as const;
  }
  if (data.approval_status === "sent_back" && data.created_by && data.created_by !== auth.user.id) return { response: NextResponse.json({ error: "Only the Work Order creator can edit a sent-back Work Order." }, { status: 403 }) } as const;
  let assignmentsQuery: any = admin.from("user_access_assignments").select("organization_id,company_id,site_id").eq("user_id", auth.user.id);
  if (scope !== null) assignmentsQuery = assignmentsQuery.in("organization_id", scope);
  const assignments = await assignmentsQuery;
  if (assignments.error) throw assignments.error;
  const siteIds = new Set((assignments.data || []).map((row: any) => row.site_id).filter(Boolean));
  const companyIds = new Set((assignments.data || []).map((row: any) => row.company_id).filter(Boolean));
  const inCompanySiteScope = tenantPlatformOwner || scope === null || (siteIds.size > 0 ? siteIds.has(data.site_id) : companyIds.size > 0 && companyIds.has(data.company_id));
  if (!inCompanySiteScope) return { response: NextResponse.json({ error: "You do not have access to this Work Order draft." }, { status: 403 }) } as const;
  return { auth, admin, data, scope, tenant } as const;
}
