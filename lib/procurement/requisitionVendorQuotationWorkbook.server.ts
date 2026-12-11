import ExcelJS from "exceljs";

const text = (value: unknown) => String(value ?? "").trim();
const address = (row: any) => [row.label || row.location_name, row.address || row.address_line1, row.address_line2, row.city, row.state, row.pincode].filter(Boolean).join(", ");

export async function resolveVendorQuotationAddresses(admin: any, requisition: any, selection: { gstRegistrationId?: string; deliveryId?: string } = {}) {
  const [billing, delivery, gst] = await Promise.all([
    admin.from("company_billing_addresses").select("id,label,address_line1,address_line2,city,state,pincode,gstin,gst_registration_id").eq("organization_id", requisition.organization_id).eq("company_id", requisition.company_id).eq("status", "active"),
    admin.from("site_delivery_locations").select("id,location_name,address,address_line1,address_line2,city,state,pincode,gstin").eq("organization_id", requisition.organization_id).eq("site_id", requisition.site_id).eq("status", "active"),
    admin.from("company_gst_registrations").select("id,gstin,state,state_code").eq("organization_id", requisition.organization_id).eq("company_id", requisition.company_id).eq("status", "active"),
  ]);
  for (const result of [billing, delivery, gst]) if (result.error) throw result.error;
  const gsts = gst.data || [];
  const selected = selection.gstRegistrationId ? gsts.find((row: any) => row.id === selection.gstRegistrationId) : gsts.length === 1 ? gsts[0] : null;
  if (!selected) throw new Error("Select the GST registration for this company before downloading.");
  const selectedDelivery = selection.deliveryId ? (delivery.data || []).find((row: any) => row.id === selection.deliveryId) : (delivery.data || []).length === 1 ? delivery.data[0] : null;
  if (!selectedDelivery) throw new Error("Select the delivery address for this site before downloading.");
  const bill = (billing.data || []).find((row: any) => row.gst_registration_id === selected.id) || billing.data?.[0];
  if (!bill) throw new Error("No billing address is configured for the selected GST registration.");
  return { gstin: selected.gstin, gstId: selected.id, deliveryId: selectedDelivery.id, billTo: address(bill), shipTo: address(selectedDelivery), options: gsts.map((row: any) => ({ gstId: row.id, gstin: row.gstin })) };
}

export async function renderVendorQuotationRequestWorkbook(row: any, addresses: any = {}) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Items & Vendor Quotation", { views: [{ showGridLines: false }] });
  sheet.columns = [{ width: 8 }, { width: 18 }, { width: 32 }, { width: 38 }, { width: 12 }, { width: 14 }, { width: 22 }, { width: 14 }, { width: 12 }, { width: 16 }];
  sheet.addRow(["Vendor Quotation Request"]); sheet.mergeCells("A1:J1");
  sheet.addRow(["Requisition", row.requisition_number || row.id, "Company", row.company?.company_name || "", "Site", row.site?.site_name || ""]);
  sheet.addRow(["Bill To", addresses.billTo || "", "Ship To", addresses.shipTo || "", "GSTIN", addresses.gstin || ""]);
  sheet.addRow([]); sheet.addRow(["S. No.", "Item Code", "Requested Item", "Specification", "Quantity", "UOM", "Offered Make / Brand", "Unit Rate", "Tax", "Line Total"]);
  for (const [index, item] of (row.items || []).entries()) sheet.addRow([index + 1, item.item_code_snapshot || "", item.item_name_snapshot || "", item.specification || "", item.quantity ?? "", item.uom_snapshot || "", "", "", "", ""]);
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } }; sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F6B4F" } };
  sheet.getRow(5).font = { bold: true, color: { argb: "FFFFFFFF" } }; sheet.getRow(5).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F6B4F" } };
  sheet.autoFilter = { from: "A5", to: `J${5 + Math.max(1, (row.items || []).length)}` };
  return workbook.xlsx.writeBuffer();
}
