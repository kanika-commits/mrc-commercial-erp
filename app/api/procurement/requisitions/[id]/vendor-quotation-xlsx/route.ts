import { NextResponse } from "next/server";
import { getVendorQuotationAddressOptions, renderVendorQuotationRequestWorkbook, resolveVendorQuotationAddresses } from "@/lib/procurement/requisitionVendorQuotationWorkbook.server";
import { adminClient, applyCompanySiteAccess, applyOrganizationAccess, jsonError, REQUISITION_MODULE, requireProcurementPermission } from "@/lib/serverProcurementAccess";

const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireProcurementPermission(request, REQUISITION_MODULE, "view");
    if ("response" in auth) return auth.response;
    const { id } = await context.params;
    const url = new URL(request.url);
    let query: any = applyOrganizationAccess(adminClient().from("purchase_requisitions").select("*, company:companies(id,company_name,company_code), site:sites(id,site_name,site_code,location,state), items:purchase_requisition_items(*, approved_makes:purchase_requisition_item_approved_makes(*))").eq("id", id).neq("status", "deleted").maybeSingle(), auth);
    if (!query) return jsonError("Requisition was not found.", 404);
    query = applyCompanySiteAccess(query, auth);
    if (!query) return jsonError("Requisition was not found.", 404);
    const { data, error } = await query;
    if (error) throw error;
    if (!data) return jsonError("Requisition was not found.", 404);
    const admin = adminClient();
    const gstRegistrationId = url.searchParams.get("gst_registration_id") || undefined;
    const deliveryId = url.searchParams.get("delivery_id") || undefined;
    if (url.searchParams.get("preview") === "1") {
      const options = await getVendorQuotationAddressOptions(admin, data);
      return NextResponse.json({ options, source: "Company/state GST Master → registered billing address; site delivery address", ...(gstRegistrationId ? { selected: await resolveVendorQuotationAddresses(admin, data, { gstRegistrationId, deliveryId }) } : {}) });
    }
    const resolved = await resolveVendorQuotationAddresses(admin, data, { gstRegistrationId, deliveryId });
    const billTo = String(url.searchParams.get("bill_to") || resolved.billTo).trim();
    const shipTo = String(url.searchParams.get("ship_to") || resolved.shipTo).trim();
    const workbook = await renderVendorQuotationRequestWorkbook(data, { billTo, shipTo, gstin: resolved.gstin, source: "GST Master → Billing Address → Site Shipping Address" });
    const filename = `${String(data.requisition_number || "requisition").replace(/[^a-zA-Z0-9._-]+/g, "_")}-vendor-quotation-request.xlsx`;
    return new NextResponse(workbook as BodyInit, { headers: { "Content-Type": XLSX_CONTENT_TYPE, "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" } });
  } catch (error: any) { return NextResponse.json({ error: error.message || "Failed to generate vendor quotation request workbook." }, { status: 500 }); }
}
