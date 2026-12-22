import { NextResponse } from "next/server";
import { adminClient, applyCompanySiteAccess, applyOrganizationAccess, jsonError, REQUISITION_MODULE } from "@/lib/serverProcurementAccess";
import { requirePurchaseOrderPermission } from "@/lib/serverPurchaseOrderAccess";
import { renderVendorQuotationRequestWorkbook, resolveVendorQuotationAddresses } from "@/lib/procurement/requisitionVendorQuotationWorkbook.server";

const clean = (value: unknown) => String(value ?? "").trim();

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const access = await requirePurchaseOrderPermission(request, REQUISITION_MODULE, "view");
    if ("response" in access) return access.response;
    const { id } = await context.params;
    const admin = adminClient();
    let query: any = applyOrganizationAccess(admin.from("purchase_requisitions").select("id,requisition_number,organization_id,company_id,site_id,company:companies(id,company_name,company_code),site:sites(id,site_name,site_code)").eq("id", id).neq("status", "deleted"), access);
    query = query && applyCompanySiteAccess(query, access);
    const { data: row, error } = query ? await query.maybeSingle() : { data: null, error: null };
    if (error) throw error;
    if (!row) return jsonError("Requisition was not found.", 404);
    const itemResult = await admin.from("purchase_requisition_items").select("item_code_snapshot,item_name_snapshot,specification,quantity,uom_snapshot").eq("requisition_id", id);
    if (itemResult.error) throw itemResult.error;
    row.items = itemResult.data || [];
    const url = new URL(request.url);
    const addresses = await resolveVendorQuotationAddresses(admin, row, { gstRegistrationId: url.searchParams.get("gst_registration_id") || undefined, deliveryId: url.searchParams.get("delivery_id") || undefined });
    if (url.searchParams.get("preview") === "1") return NextResponse.json({ options: [{ ...addresses.options[0], billTo: addresses.billTo, gstin: addresses.gstin, deliveries: [{ id: addresses.deliveryId, label: addresses.shipTo }] }], source: "GST Master" });
    const buffer = await renderVendorQuotationRequestWorkbook(row, addresses);
    const filename = `${clean(row.requisition_number || "requisition").replace(/[^a-z0-9._-]+/gi, "_")}-vendor-quotation.xlsx`;
    return new NextResponse(buffer, { status: 200, headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${filename}"` } });
  } catch (error: any) {
    return jsonError(error.message || "Failed to export vendor quotation.", 500);
  }
}
