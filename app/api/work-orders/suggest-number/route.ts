import { NextResponse } from "next/server";
import { requireExactPermission } from "@/lib/serverPermissions";
import { adminClient, hasGlobalProcurementAccess } from "@/lib/serverProcurementAccess";
import { isInOrganizationScope, loadActorOrganizationScope, resolveWriteOrganizationId } from "@/lib/serverOrganizationScope";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";

const text = (value: unknown) => String(value ?? "").trim();

export async function GET(request: Request) {
  const auth = await requireExactPermission(request, "work_order_forms", "add");
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  const companyId = text(url.searchParams.get("company_id"));
  const siteId = text(url.searchParams.get("site_id"));
  if (!companyId || !siteId) return NextResponse.json({ error: "Company and site are required." }, { status: 400 });

  const admin = adminClient();
  const tenant = await resolveTenantContextForRequest(admin, request, auth.user);
  if (!tenant) return NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 });
  const scope = await loadActorOrganizationScope(admin, auth);
  const [{ data: company, error: companyError }, { data: site, error: siteError }] = await Promise.all([
    admin.from("companies").select("id,organization_id,company_code,status").eq("id", companyId).maybeSingle(),
    admin.from("sites").select("id,organization_id,company_id,site_code,status").eq("id", siteId).maybeSingle(),
  ]);
  if (companyError) throw companyError;
  if (siteError) throw siteError;
  const activeOrganizationId = resolveWriteOrganizationId(scope, company?.organization_id);
  const access: any = auth;
  const globalAccess = hasGlobalProcurementAccess(auth);
  const companyAllowed = globalAccess || (access.companies || []).length === 0 || access.companies.includes(companyId);
  const siteAllowed = globalAccess || (access.sites || []).length === 0 || access.sites.includes(siteId);
  if (!company || !site || tenant.organizationId !== company?.organization_id || !activeOrganizationId || company.status !== "active" || site.status !== "active" || company.organization_id !== site.organization_id || company.organization_id !== activeOrganizationId || !isInOrganizationScope(scope, company.organization_id) || !companyAllowed || !siteAllowed) {
    return NextResponse.json({ error: "Selected company and site are not in the authorized scope." }, { status: 403 });
  }
  if (!company.company_code || !site.site_code) return NextResponse.json({ error: "Selected company and site must have codes." }, { status: 400 });

  const prefix = `${site.site_code}/${company.company_code}/`;
  const { data: rows, error } = await admin.from("work_orders").select("wo_number").eq("organization_id", company.organization_id).eq("company_id", company.id).eq("site_id", site.id).like("wo_number", `${prefix}%`);
  if (error) return NextResponse.json({ error: "Could not read existing Work Order numbers. Please try again." }, { status: 503 });
  const validNumbers = (rows || []).map((row) => Number(String(row.wo_number || "").split("/").pop())).filter((value) => Number.isInteger(value) && value >= 1);
  const next = validNumbers.length ? Math.max(...validNumbers) + 1 : 101;
  return NextResponse.json({ wo_number: `${prefix}${next}` });
}
