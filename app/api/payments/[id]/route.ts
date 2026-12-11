import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/serverPermissions";
import { adminClient } from "@/lib/serverProcurementAccess";
import { resolveTenantContextForRequest } from "@/lib/serverTenantContext";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePermission(request, "payments", "view");
    if ("response" in access) return access.response;
    const admin = adminClient();
    const tenant = await resolveTenantContextForRequest(admin, request, access.user);
    if (!tenant?.organizationId) return NextResponse.json({ error: "Tenant context could not be verified." }, { status: 403 });
    const { id } = await params;
    const { data: payment, error } = await admin.from("payments").select("*").eq("id", id).eq("organization_id", tenant.organizationId).maybeSingle();
    if (error) throw error;
    if (!payment) return NextResponse.json({ error: "Payment was not found." }, { status: 404 });
    const [invoice, workOrder, vendor, account] = await Promise.all([
      payment.invoice_id ? admin.from("invoices").select("id, invoice_number, invoice_date, invoice_amount, taxable_amount, gst_amount, itc_status").eq("id", payment.invoice_id).eq("organization_id", tenant.organizationId).maybeSingle() : { data: null, error: null },
      payment.work_order_id ? admin.from("work_orders").select("id, wo_number, company_id, site_id").eq("id", payment.work_order_id).eq("organization_id", tenant.organizationId).maybeSingle() : { data: null, error: null },
      payment.vendor_id ? admin.from("vendors").select("id, vendor_name, pan, gstin").eq("id", payment.vendor_id).eq("organization_id", tenant.organizationId).maybeSingle() : { data: null, error: null },
      payment.company_bank_account_id ? admin.from("company_bank_accounts").select("id, bank_name, account_number, ifsc").eq("id", payment.company_bank_account_id).eq("organization_id", tenant.organizationId).maybeSingle() : { data: null, error: null },
    ]);
    for (const result of [invoice, workOrder, vendor, account]) if (result.error) throw result.error;
    const [company, site] = await Promise.all([
      workOrder.data?.company_id ? admin.from("companies").select("id, company_name, company_code").eq("id", workOrder.data.company_id).eq("organization_id", tenant.organizationId).maybeSingle() : { data: null, error: null },
      workOrder.data?.site_id ? admin.from("sites").select("id, site_name, site_code").eq("id", workOrder.data.site_id).eq("organization_id", tenant.organizationId).maybeSingle() : { data: null, error: null },
    ]);
    if (company.error || site.error) throw company.error || site.error;
    return NextResponse.json({ payment, invoice: invoice.data, workOrder: workOrder.data, company: company.data, site: site.data, vendor: vendor.data, account: account.data });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Could not load payment." }, { status: 500 });
  }
}
