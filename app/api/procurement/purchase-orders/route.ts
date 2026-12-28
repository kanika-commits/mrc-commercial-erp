import { NextResponse } from "next/server";
import { adminClient, applyCompanySiteAccess, applyOrganizationAccess, jsonError, text, validateOrganizationSiteAccess } from "@/lib/serverProcurementAccess";
import { requirePurchaseOrderPermission } from "@/lib/serverPurchaseOrderAccess";
import { attachCurrentSendBackComments } from "@/lib/procurement/poSendBackPresentation";
import { trackDisposableProcurementRecord } from "@/lib/disposableProcurementCleanup.server";
import { isPurchaseOrderRevision, purchaseOrderRevisionIndicator } from "@/lib/procurement/purchaseOrderRevisionStatus";

const MODULE = "procurement_purchase_orders";
const PO_PURPOSES = new Set(["General Purchase", "Asset Purchase", "Recover from contractor"]);
async function persistRecoveryFields(admin: any, purchaseOrderId: string, organizationId: string, purpose: string, recoveryVendorId: string, recoveryWorkOrderId: string) {
  const result = await admin.from("procurement_purchase_orders")
    .update({ purpose, recovery_vendor_id: purpose === "Recover from contractor" ? recoveryVendorId : null, recovery_work_order_id: purpose === "Recover from contractor" ? recoveryWorkOrderId : null })
    .eq("id", purchaseOrderId)
    .eq("organization_id", organizationId);
  if (result.error) throw result.error;
}
function normalizePurchaseOrderItems(items: any[]) {
  return items.map((item) => {
    const { description, specification, ...rest } = item || {};
    return { ...rest, specification: description ?? specification ?? "" };
  });
}
function actor(auth: any) { return { user_id: auth.user.id, name: text(auth.user.user_metadata?.full_name || auth.user.user_metadata?.name || auth.user.email), email: auth.user.email || null }; }
function normalizeAdditionalCharges(value: unknown) {
  if (!Array.isArray(value)) return { charges: [], error: null };
  const charges = value.map((charge: any) => {
    const name = text(charge?.name);
    const amount = Number(charge?.amount);
    return { name, amount };
  });
  if (charges.some((charge) => !charge.name || !Number.isFinite(charge.amount) || charge.amount < 0)) return { charges: [], error: "Each additional charge needs a name and a valid non-negative amount." };
  return { charges, error: null };
}

export async function GET(request: Request) {
  const startedAt = Date.now();
  const stage = (name: string) => { if (process.env.NODE_ENV !== "production") console.info(`[po-runtime] ${name} ${Date.now() - startedAt}ms`); };
  try {
    const auth = await requirePurchaseOrderPermission(request, MODULE, "view"); if ("response" in auth) return auth.response;
    stage("authorization");
    const params = new URL(request.url).searchParams;
    const admin = adminClient(); let query: any = applyOrganizationAccess(admin.from("procurement_purchase_orders").select("*, company:companies!procurement_purchase_orders_company_id_fkey(id,company_name,company_code), site:sites(id,site_name,site_code)").order("created_at", { ascending: false }), auth);
    query = query && applyCompanySiteAccess(query, auth); if (!query) return NextResponse.json({ purchase_orders: [] });
    if (text(params.get("source_type"))) query = query.eq("source_type", text(params.get("source_type")));
    if (text(params.get("status"))) query = query.eq("status", text(params.get("status")));
    if (text(params.get("company_id"))) query = query.eq("company_id", text(params.get("company_id")));
    if (text(params.get("site_id"))) query = query.eq("site_id", text(params.get("site_id")));
    if (text(params.get("vendor_id"))) query = query.eq("vendor_id", text(params.get("vendor_id")));
    if (text(params.get("from_date"))) query = query.gte("po_date", text(params.get("from_date")));
    if (text(params.get("to_date"))) query = query.lte("po_date", text(params.get("to_date")));
    const { data, error } = await query; if (error) throw error;
    stage(`purchase-orders rows=${data?.length || 0}`);
    const allPurchaseOrders = data || [];
    const itemsByPurchaseOrder = new Map<string, any[]>();
    const purchaseOrderIdsForItems = allPurchaseOrders.map((row: any) => row.id).filter(Boolean);
    if (purchaseOrderIdsForItems.length) {
      const itemResult = await admin.from("procurement_purchase_order_items").select("*").in("purchase_order_id", purchaseOrderIdsForItems);
      if (itemResult.error) throw itemResult.error;
      for (const item of itemResult.data || []) {
        const key = String(item.purchase_order_id || "");
        itemsByPurchaseOrder.set(key, [...(itemsByPurchaseOrder.get(key) || []), item]);
      }
    }
    stage(`items rows=${[...itemsByPurchaseOrder.values()].reduce((sum, rows) => sum + rows.length, 0)}`);
    for (const row of allPurchaseOrders) row.items = itemsByPurchaseOrder.get(String(row.id)) || [];
    const families = new Map<string, any[]>();
    for (const row of allPurchaseOrders) {
      const key = row.revision_family_id || row.id;
      families.set(key, [...(families.get(key) || []), row]);
    }
    let purchaseOrders = [...families.values()]
      .map((family) => {
        const open = family.filter((row) => isPurchaseOrderRevision(row) && ["draft", "pending_approval", "sent_back"].includes(row.status)).sort((a, b) => Number(b.revision_no || 0) - Number(a.revision_no || 0))[0];
        const effective = family.filter((row) => ["approved", "issued"].includes(row.status) && !row.superseded_by_revision_id).sort((a, b) => Number(b.revision_no || 0) - Number(a.revision_no || 0))[0];
        const selected = open || effective || [...family].sort((a, b) => Number(b.revision_no || 0) - Number(a.revision_no || 0))[0];
        return selected ? { ...selected, revision_indicator: purchaseOrderRevisionIndicator(selected, Boolean(open)) || (effective ? "Current" : "Historical"), revision_history: family } : null;
      })
      .filter(Boolean);
    const purchaseOrderIds = purchaseOrders.map((row: any) => row.id).filter(Boolean);
    if (purchaseOrderIds.length) {
      const events = await admin.from("procurement_purchase_order_events")
        .select("purchase_order_id,event_type,event_note,created_at")
        .in("purchase_order_id", purchaseOrderIds)
        .eq("event_type", "send_back")
        .order("created_at", { ascending: false });
      if (events.error) throw events.error;
      purchaseOrders = attachCurrentSendBackComments(purchaseOrders as any[], events.data || []);
    }
    const approvedIds = purchaseOrders.filter((row: any) => ["approved", "issued"].includes(row.status)).map((row: any) => row.id);
    if (approvedIds.length) {
      const signedDocumentOrganizationIds = [...new Set(purchaseOrders.filter((row: any) => approvedIds.includes(row.id)).map((row: any) => row.organization_id).filter(Boolean))];
      const signedDocuments = await admin.from("procurement_purchase_order_documents")
        .select("id,purchase_order_id,original_file_name,mime_type,size_bytes,storage_bucket,storage_key,created_at")
        .in("purchase_order_id", approvedIds).in("organization_id", signedDocumentOrganizationIds).eq("document_type", "signed_po").eq("status", "active")
        .order("created_at", { ascending: false });
      if (signedDocuments.error) throw signedDocuments.error;
      const latestByPo = new Map<string, any>();
      const latestDocuments = (signedDocuments.data || []).filter((document: any, index: number, documents: any[]) => documents.findIndex((candidate) => candidate.purchase_order_id === document.purchase_order_id) === index);
      const signedRows = latestDocuments.map((document: any) => ({
        purchase_order_id: document.purchase_order_id,
        value: {
          id: document.id,
          original_file_name: document.original_file_name,
          mime_type: document.mime_type,
          size_bytes: document.size_bytes,
          created_at: document.created_at,
          signed_url: null,
        },
      }));
      for (const row of signedRows) latestByPo.set(row.purchase_order_id, row.value);
      for (const row of purchaseOrders) row.signed_po_document = latestByPo.get(row.id) || null;
    }
    stage(`complete rows=${purchaseOrders.length}`);
    return NextResponse.json({ purchase_orders: purchaseOrders });
  } catch (error: any) { return jsonError(error.message || "Failed to load Purchase Orders.", 500); }
}

export async function POST(request: Request) {
  try {
    const auth = await requirePurchaseOrderPermission(request, MODULE, "add"); if ("response" in auth) return auth.response;
    const body = await request.json().catch(() => ({}));
    const sourceType = text(body.source_type) || "direct";
    const admin = adminClient();
    if (sourceType !== "direct" && sourceType !== "indent") return jsonError("Purchase Order source is invalid.", 400);
    const companyId = text(body.company_id), siteId = text(body.site_id), vendorId = text(body.vendor_id);
    if (!companyId || !siteId || !vendorId) return jsonError("Company, site and Vendor are required.", 400);
    const selectedCompanyId: string = String(companyId);
    const selectedSiteId: string = String(siteId);
    const selectedVendorId: string = String(vendorId);
    const scope = await validateOrganizationSiteAccess(admin, auth, selectedCompanyId, selectedSiteId); if ("error" in scope) return jsonError(String(scope.error), Number(scope.status || 400));
    const organizationId = "organizationId" in scope ? scope.organizationId : null;
    if (!organizationId) return jsonError("Selected company/site organization is invalid.", 400);
    const vendor = await admin.from("vendors").select("id,organization_id,vendor_name,address,pan,gstin,status,is_deleted").eq("id", selectedVendorId).eq("organization_id", organizationId).maybeSingle();
    if (vendor.error) throw vendor.error; if (!vendor.data || vendor.data.status === "deleted" || vendor.data.is_deleted) return jsonError("Vendor is invalid for the selected organization.", 400);
    if (!text(vendor.data.address)) return jsonError("Vendor Address is required before creating the Purchase Order.", 400);
    const items = normalizePurchaseOrderItems(Array.isArray(body.items) ? body.items : []);
    if (!items.length) return jsonError("At least one Purchase Order item is required.", 400);
    if (items.some((item: any) => !text(item.item_name) || Number(item.quantity) <= 0 || !Number.isFinite(Number(item.quantity)) || Number(item.unit_rate || 0) < 0 || Number(item.gst_rate || 0) < 0)) return jsonError("Each item needs a name, positive quantity, non-negative rate and valid GST.", 400);
    const additional = normalizeAdditionalCharges(body.commercial?.additional_charges);
    if (additional.error) return jsonError(additional.error, 400);
    const purpose = text(body.commercial?.purpose) || "General Purchase";
    if (!PO_PURPOSES.has(purpose)) return jsonError("Purchase Order purpose is invalid.", 400);
    const recoveryWorkOrderId = text(body.commercial?.recovery_work_order_id);
    const recoveryVendorId = text(body.commercial?.recovery_vendor_id);
    if (purpose === "Recover from contractor" && !recoveryVendorId) return jsonError("A recovery contractor is required for contractor recovery Purchase Orders.", 400);
    if (purpose === "Recover from contractor" && !recoveryWorkOrderId) return jsonError("A linked Work Order is required for contractor recovery Purchase Orders.", 400);
    if (purpose === "Recover from contractor" && recoveryWorkOrderId) {
      const recoveryWorkOrder = await admin.from("work_orders").select("id,organization_id,company_id,site_id").eq("id", recoveryWorkOrderId).eq("organization_id", organizationId).eq("company_id", selectedCompanyId).eq("site_id", selectedSiteId).maybeSingle();
      if (recoveryWorkOrder.error) throw recoveryWorkOrder.error;
      if (!recoveryWorkOrder.data) return jsonError("The linked Work Order is outside the selected organization/site scope.", 403);
      const vendorLink = await admin.from("work_order_vendors").select("id,work_order_id,vendor_id,vendor_role,is_primary").eq("work_order_id", recoveryWorkOrderId).eq("vendor_id", recoveryVendorId).maybeSingle();
      if (vendorLink.error) throw vendorLink.error;
      if (!vendorLink.data || !["Main Contractor", "Subcontractor"].includes(String(vendorLink.data.vendor_role || ""))) return jsonError("The recovery Work Order must be linked to the selected Purchase Order vendor as a main contractor or subcontractor.", 400);
    }
    const keyTerms = Array.isArray(body.key_terms) ? body.key_terms : [];
    if (keyTerms.length < 4 || keyTerms.slice(0, 4).some((term: any) => !text(term?.terms)) || keyTerms.slice(4).some((term: any) => !text(term?.description) || !text(term?.terms))) return jsonError("All default Key Terms and any additional terms must have meaningful values.", 400);
    const itemIds = [...new Set(items.map((item: any) => text(item.item_id || item.procurement_item_id)).filter(Boolean))];
    if (itemIds.length) {
      const itemResult = await admin.from("procurement_items").select("id").in("id", itemIds).eq("organization_id", organizationId).eq("status", "active");
      if (itemResult.error) throw itemResult.error;
      if ((itemResult.data || []).length !== itemIds.length) return jsonError("One or more Purchase Order items are invalid for the selected organization.", 400);
    }
    let requisitionId: string | null = null; let requisitionNumber = "";
    if (sourceType === "indent") {
      requisitionId = text(body.source_requisition_id); if (!requisitionId) return jsonError("Material Indent is required for this source.", 400);
      const requisition = await admin.from("purchase_requisitions").select("id,requisition_number,organization_id,company_id,site_id").eq("id", requisitionId).maybeSingle();
      if (requisition.error) throw requisition.error; if (!requisition.data || requisition.data.organization_id !== organizationId || requisition.data.company_id !== selectedCompanyId || requisition.data.site_id !== selectedSiteId) return jsonError("Material Indent is outside the selected scope.", 403);
      requisitionNumber = requisition.data.requisition_number;
      if (items.some((item: any) => !text(item.source_requisition_line_key))) return jsonError("Every Indent item must include its source line.", 400);
    }
    const [contact, primaryGstin] = await Promise.all([
      admin.from("vendor_contacts").select("contact_name,contact_number,email,designation").eq("vendor_id", selectedVendorId).order("is_primary", { ascending: false }).limit(1).maybeSingle(),
      admin.from("vendor_gstins").select("gstin").eq("vendor_id", selectedVendorId).eq("is_primary", true).maybeSingle(),
    ]);
    if (contact.error) throw contact.error;
    if (primaryGstin.error) throw primaryGstin.error;
    const vendorSnapshot = { vendor_name: vendor.data.vendor_name, address: vendor.data.address || null, gstin: primaryGstin.data?.gstin || vendor.data.gstin || null, pan: vendor.data.pan || null, contact_person: contact.data?.contact_name || null, phone: contact.data?.contact_number || null, email: contact.data?.email || null, designation: contact.data?.designation || null };
    const creationRequestId = text(body.creation_request_id) || null;
    if (creationRequestId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(creationRequestId)) return jsonError("Creation request ID is invalid.", 400);
    const { recovery_vendor_id: _recoveryVendorId, recovery_work_order_id: _recoveryWorkOrderId, ...commercialInput } = body.commercial || {};
    const recoveryCommercial = purpose === "Recover from contractor" ? { recovery_work_order_id: recoveryWorkOrderId, recovery_vendor_id: recoveryVendorId } : {};
    const rpcArgs: any = { p_source_type: sourceType, p_organization_id: organizationId, p_company_id: selectedCompanyId, p_site_id: selectedSiteId, p_vendor_id: selectedVendorId, p_vendor_snapshot: vendorSnapshot, p_source_requisition_id: requisitionId, p_source_requisition_number: requisitionNumber, p_items: items, p_fields: { po_date: text(body.po_date), delivery: body.delivery || {}, master_selection: body.master_selection || {}, commercial: { ...commercialInput, purpose, ...recoveryCommercial, additional_charges: additional.charges, key_terms: keyTerms }, standard_terms: text(body.standard_terms), standard_terms_template_id: text(body.standard_terms_template_id), standard_terms_sections: Array.isArray(body.standard_terms_sections) ? body.standard_terms_sections : [] }, p_actor: actor(auth) };
    const rpcName = creationRequestId ? "create_procurement_purchase_order_draft_idempotent_atomic" : "create_procurement_purchase_order_draft_atomic";
    if (creationRequestId) rpcArgs.p_creation_request_id = creationRequestId;
    const result = await admin.rpc(rpcName, rpcArgs);
    if (result.error) {
      const message = String(result.error.message || "");
      if (/approved Indent line/i.test(message)) return jsonError("One or more Indent lines are not approved for Purchase.", 400);
      if (/remaining approved Indent quantity/i.test(message)) return jsonError("Requested quantity exceeds the remaining Indent quantity.", 400);
      throw result.error;
    }
    const createdId = result.data?.purchase_order_id;
    if (createdId) {
      const persistedRecoveryFields = await admin.from("procurement_purchase_orders").update(purpose === "Recover from contractor" ? { purpose, recovery_work_order_id: recoveryWorkOrderId, recovery_vendor_id: recoveryVendorId } : { purpose }).eq("id", createdId).eq("organization_id", organizationId);
      if (persistedRecoveryFields.error) throw persistedRecoveryFields.error;
      await trackDisposableProcurementRecord(admin, organizationId, "procurement_purchase_orders", createdId);
    }
    return NextResponse.json({ result: result.data }, { status: 201 });
  } catch (error: any) { return jsonError(error.message || "Failed to create Purchase Order.", 500); }
}
