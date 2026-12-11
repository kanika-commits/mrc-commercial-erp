import { NextResponse } from "next/server";
import { adminClient, requireProcurementAny, requireProcurementPermission } from "@/lib/serverProcurementAccess";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";

type PermissionCheck = { moduleCode: string; actionCode: string };

async function bindToTrustedTenant(request: Request, access: any) {
  if ("response" in access) return access;
  const tenant = await resolveTenantContextForRequest(adminClient(), request, access.user);
  if (!tenant?.organizationId) {
    return { response: NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 }) } as const;
  }

  return {
    ...access,
    organizations: [tenant.organizationId],
    companies: tenant.companyAccess,
    sites: tenant.siteAccess,
    tenantContext: tenant,
  };
}

export async function requirePurchaseOrderPermission(request: Request, moduleCode: string, actionCode: string) {
  return bindToTrustedTenant(request, await requireProcurementPermission(request, moduleCode, actionCode));
}

export async function requirePurchaseOrderAny(request: Request, checks: PermissionCheck[]) {
  return bindToTrustedTenant(request, await requireProcurementAny(request, checks));
}
