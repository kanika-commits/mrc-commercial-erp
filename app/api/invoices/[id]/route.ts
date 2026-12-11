import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/serverPermissions";
import { adminClient } from "@/lib/serverProcurementAccess";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission(request, "invoices", "view");
    if ("response" in access) return access.response;
    const admin = adminClient();
    const tenant = await resolveTenantContextForRequest(admin, request, access.user);
    if (!tenant?.organizationId) return NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 });
    const { id } = await params;
    const { data: invoice, error } = await admin.from("invoices").select("*").eq("id", id).eq("organization_id", tenant.organizationId).maybeSingle();
    if (error) throw error;
    if (!invoice) return NextResponse.json({ error: "Invoice was not found." }, { status: 404 });
    const [workOrder, vendor] = await Promise.all([
      invoice.work_order_id ? admin.from("work_orders").select("id, wo_number, wo_value, wo_date, company_id, site_id").eq("id", invoice.work_order_id).eq("organization_id", tenant.organizationId).maybeSingle() : { data: null, error: null },
      invoice.vendor_id ? admin.from("vendors").select("id, vendor_name, pan, gstin").eq("id", invoice.vendor_id).eq("organization_id", tenant.organizationId).maybeSingle() : { data: null, error: null },
    ]);
    if (workOrder.error || vendor.error) throw workOrder.error || vendor.error;
    const [company, site] = await Promise.all([
      workOrder.data?.company_id ? admin.from("companies").select("id, company_name, company_code").eq("id", workOrder.data.company_id).eq("organization_id", tenant.organizationId).maybeSingle() : { data: null, error: null },
      workOrder.data?.site_id ? admin.from("sites").select("id, site_name, site_code").eq("id", workOrder.data.site_id).eq("organization_id", tenant.organizationId).maybeSingle() : { data: null, error: null },
    ]);
    if (company.error || site.error) throw company.error || site.error;
    return NextResponse.json({ invoice, workOrder: workOrder.data, company: company.data, site: site.data, vendor: vendor.data });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Could not load invoice." }, { status: 500 });
  }
}
