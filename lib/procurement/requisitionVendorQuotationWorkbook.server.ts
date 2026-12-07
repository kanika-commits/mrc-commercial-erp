import ExcelJS from "exceljs";

const GREEN = "1F6B4F";
const PALE_GREEN = "F4FAF7";
const BORDER = "B7CEC3";
const ENTRY_FILL = "FFF6D6";
const BODY_FONT = { name: "Arial", size: 10, color: { argb: "FF1F2937" } };

const text = (value: unknown) => String(value ?? "").trim();
const display = (value: unknown) => text(value) || "";
const thinBorder: Partial<ExcelJS.Borders> = { top: { style: "thin", color: { argb: BORDER } }, left: { style: "thin", color: { argb: BORDER } }, bottom: { style: "thin", color: { argb: BORDER } }, right: { style: "thin", color: { argb: BORDER } } };

const normalizeState = (value: unknown) => text(value).toLowerCase().replace(/[^a-z0-9]/g, "");

export async function getVendorQuotationAddressOptions(admin: any, row: any) {
  const [deliveryResult, billingResult, gstResult] = await Promise.all([
    admin.from("site_delivery_locations").select("id,location_name,address,address_line1,address_line2,city,state,pincode,gstin,is_default,status,billing_address_id,company_id,site_id").eq("organization_id", row.organization_id).eq("site_id", row.site_id).eq("status", "active"),
    admin.from("company_billing_addresses").select("id,label,address_line1,address_line2,city,state,pincode,gstin,is_default,status,gst_registration_id,company_id").eq("organization_id", row.organization_id).eq("company_id", row.company_id).eq("status", "active"),
    admin.from("company_gst_registrations").select("id,gstin,company_id,state,state_code,is_default,status").eq("organization_id", row.organization_id).eq("company_id", row.company_id).eq("status", "active"),
  ]);
  if (deliveryResult.error) throw deliveryResult.error;
  if (billingResult.error) throw billingResult.error;
  if (gstResult.error) throw gstResult.error;
  const deliveryRows = (deliveryResult.data || []).filter((item: any) => !item.company_id || item.company_id === row.company_id);
  const siteDeliveryRows = deliveryRows.length ? deliveryRows : text(row.site?.location) ? [{ id: `site:${row.site_id}`, location_name: row.site?.site_name, address: row.site.location, company_id: row.company_id, site_id: row.site_id }] : [];
  const billingRows = billingResult.data || [];
  const gstRows = gstResult.data || [];
  const siteState = normalizeState(row.site?.state);
  const stateGsts = gstRows.filter((item: any) => normalizeState(item.state) === siteState || normalizeState(item.state_code) === siteState);
  if (!stateGsts.length) throw new Error("No active GST registration is configured for the selected company and site state.");
  const options = stateGsts.map((gst: any) => {
    const billing = billingRows.find((item: any) => item.gst_registration_id === gst.id);
    const deliveries = siteDeliveryRows;
    return { gstId: gst.id, gstin: text(gst.gstin || billing?.gstin), billTo: billing ? [billing.label, billing.address_line1, billing.address_line2, billing.city, billing.state, billing.pincode].filter(Boolean).join(", ") : "", deliveries: deliveries.map((delivery: any) => ({ id: delivery.id, label: [delivery.location_name || row.site?.site_name, delivery.address || delivery.address_line1, delivery.address_line2, delivery.city, delivery.state, delivery.pincode].filter(Boolean).join(", ") })) };
  }).filter((item: any) => item.billTo);
  if (!options.length) throw new Error("No billing address is linked to an active GST registration for the selected company and site state.");
  return options;
}

export async function resolveVendorQuotationAddresses(admin: any, row: any, selection: { gstRegistrationId?: string; deliveryId?: string } = {}) {
  const options = await getVendorQuotationAddressOptions(admin, row);
  const selected = selection.gstRegistrationId ? options.find((item: any) => item.gstId === selection.gstRegistrationId) : options.length === 1 ? options[0] : null;
  if (!selected) throw new Error("Multiple GST registrations apply to the selected company and site state. Select the correct GST registration before downloading.");
  const delivery = selection.deliveryId ? selected.deliveries.find((item: any) => item.id === selection.deliveryId) : selected.deliveries.length === 1 ? selected.deliveries[0] : null;
  if (!delivery) throw new Error(selected.deliveries.length ? "Select the delivery address for the selected site before downloading." : "No delivery address is configured for the selected site and GST registration.");
  return { gstin: selected.gstin, gstId: selected.gstId, deliveryId: delivery.id, billTo: selected.billTo, shipTo: delivery.label, gstOptions: options.map((item: any) => ({ id: item.gstId, gstin: item.gstin, billTo: item.billTo, deliveries: item.deliveries })) };
}

export async function renderVendorQuotationRequestWorkbook(row: any, addresses: { billTo?: string; shipTo?: string; gstin?: string; source?: string } = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SiteQube";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Items & Vendor Quotation", { views: [{ showGridLines: false }] });
  sheet.columns = [
    { width: 3 }, { width: 7 }, { width: 18 }, { width: 38 }, { width: 40 }, { width: 12 }, { width: 12 },
    { width: 24 }, { width: 28 }, { width: 15 }, { width: 17 }, { width: 20 },
  ];
  sheet.getCell("B2").value = "Vendor Quotation Request";
  sheet.mergeCells("B2:L2");
  sheet.getCell("B3").value = "Items & Vendor Quotation";
  sheet.mergeCells("B3:L3");
  sheet.getRow(2).height = 28;
  sheet.getRow(3).height = 18;
  sheet.getCell("B2").font = { name: "Arial", size: 16, bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getCell("B2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } };
  sheet.getCell("B3").font = { name: "Arial", size: 10, italic: true, color: { argb: GREEN } };
  sheet.getRow(2).eachCell((cell) => { cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } }; });

  sheet.getCell("B5").value = "Bill To";
  sheet.getCell("G5").value = "Ship To";
  sheet.mergeCells("B5:F5");
  sheet.mergeCells("G5:L5");
  for (const addressHeader of ["B5", "G5"]) {
    const cell = sheet.getCell(addressHeader);
    cell.font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } };
  }
  sheet.getCell("B6").value = display(addresses.billTo);
  sheet.getCell("G6").value = display(addresses.shipTo);
  sheet.mergeCells("B6:F7");
  sheet.mergeCells("G6:L7");
  for (const addressCell of ["B6", "G6"]) {
    const cell = sheet.getCell(addressCell);
    cell.alignment = { vertical: "top", wrapText: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PALE_GREEN } };
    cell.border = thinBorder;
  }
  for (const rowNumber of [5, 6, 7, 8]) sheet.getCell(`G${rowNumber}`).border = { ...thinBorder, left: { style: "medium", color: { argb: GREEN } } };
  const addressLines = Math.max(1, Math.ceil(Math.max(display(addresses.billTo).length, display(addresses.shipTo).length) / 72));
  const addressBlockHeight = Math.max(36, Math.min(72, 24 + addressLines * 12));
  sheet.getRow(6).height = addressBlockHeight / 2;
  sheet.getRow(7).height = addressBlockHeight / 2;
  sheet.getCell("B8").value = "GSTIN";
  sheet.getCell("C8").value = display(addresses.gstin);
  sheet.getCell("G8").value = "Address source";
  sheet.getCell("H8").value = display(addresses.source || "GST Master");
  sheet.mergeCells("C8:F8");
  sheet.mergeCells("H8:L8");
  for (const labelCell of ["B8", "G8"]) sheet.getCell(labelCell).font = { name: "Arial", size: 10, bold: true, color: { argb: GREEN } };
  for (const valueCell of ["C8", "H8"]) { sheet.getCell(valueCell).font = { name: "Arial", size: 10, color: { argb: GREEN } }; sheet.getCell(valueCell).alignment = { wrapText: true }; }

  sheet.getCell("B9").value = "Vendor details and terms";
  sheet.mergeCells("B9:L9");
  sheet.getCell("B9").font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getCell("B9").fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } };
  const vendorFields = [
    [10, [["B", "C", "Vendor Name", "D", "F"], ["G", "H", "Quotation Number", "I", "L"]]],
    [11, [["B", "C", "Quotation Date", "D", "F"], ["G", "H", "Quote Validity", "I", "L"]]],
    [12, [["B", "C", "Delivery Lead Time", "D", "F"], ["G", "H", "Freight / Other Charges", "I", "L"]]],
  ];
  for (const [rowNumber, fields] of vendorFields as any[]) {
    for (const [labelStart, labelEnd, label, valueStart, valueEnd] of fields) {
      sheet.getCell(`${labelStart}${rowNumber}`).value = label;
      sheet.mergeCells(`${labelStart}${rowNumber}:${labelEnd}${rowNumber}`);
      sheet.getCell(`${valueStart}${rowNumber}`).value = "";
      sheet.mergeCells(`${valueStart}${rowNumber}:${valueEnd}${rowNumber}`);
    }
  }
  sheet.getCell("B13").value = "Payment Terms";
  sheet.mergeCells("B13:C13");
  sheet.getCell("D13").value = "";
  sheet.mergeCells("D13:L14");
  sheet.getCell("B15").value = "Vendor Remarks";
  sheet.mergeCells("B15:C15");
  sheet.getCell("D15").value = "";
  sheet.mergeCells("D15:L15");
  for (let rowNumber = 10; rowNumber <= 15; rowNumber += 1) {
    for (const col of ["B", "G"]) sheet.getCell(`${col}${rowNumber}`).font = { name: "Arial", size: 10, bold: true, color: { argb: GREEN } };
    for (const col of ["D", "I"]) {
      const cell = sheet.getCell(`${col}${rowNumber}`);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ENTRY_FILL } };
      cell.border = thinBorder;
      cell.alignment = { horizontal: "left", vertical: "top", wrapText: true };
      cell.font = BODY_FONT;
    }
  }
  sheet.getCell("B13").font = { name: "Arial", size: 10, bold: true, color: { argb: GREEN } };
  sheet.getCell("B14").font = { name: "Arial", size: 10, bold: true, color: { argb: GREEN } };
  sheet.getCell("B15").font = { name: "Arial", size: 10, bold: true, color: { argb: GREEN } };
  for (const cellRef of ["D13", "D15"]) { sheet.getCell(cellRef).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ENTRY_FILL } }; sheet.getCell(cellRef).alignment = { horizontal: "left", vertical: "top", wrapText: true }; sheet.getCell(cellRef).border = thinBorder; sheet.getCell(cellRef).font = BODY_FONT; }
  for (const range of ["D10:F10", "I10:L10", "D11:F11", "I11:L11", "D12:F12", "I12:L12", "D13:L14", "D15:L15"]) {
    const [start, end] = range.split(":");
    const startCell = sheet.getCell(start);
    const endCell = sheet.getCell(end);
    for (let rowNumber = startCell.row; rowNumber <= endCell.row; rowNumber += 1) for (let colNumber = startCell.col; colNumber <= endCell.col; colNumber += 1) sheet.getCell(rowNumber, colNumber).border = thinBorder;
  }
  sheet.getCell("I11").alignment = { horizontal: "center", vertical: "top", wrapText: true };
  for (const rowNumber of [10, 11, 12, 15]) sheet.getRow(rowNumber).height = 30;
  sheet.getRow(13).height = 34;
  sheet.getRow(14).height = 34;

  sheet.getCell("B17").value = "Items & Vendor Quotation";
  sheet.mergeCells("B17:L17");
  sheet.getCell("B17").font = { name: "Arial", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getCell("B17").fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } };
  const headers = ["S. No.", "Item Code", "Requested Item", "Specification", "Quantity", "UOM", "Offered Make / Brand", "Offered Specification", "Unit Rate", "Tax", "Line Total"];
  const headerRow = sheet.getRow(18);
  headers.forEach((header, index) => { const cell = headerRow.getCell(index + 2); cell.value = header; cell.font = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } }; cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true }; cell.border = thinBorder; });
  headerRow.height = 30;
  for (const [index, item] of (row.items || []).entries()) {
    const dataRow = sheet.getRow(19 + index);
    const values = [index + 1, display(item.item_code_snapshot), display(item.item_name_snapshot), display(item.specification), item.quantity ?? "", display(item.uom_snapshot), "", "", "", "", ""];
    values.forEach((value, valueIndex) => { const cell = dataRow.getCell(valueIndex + 2); cell.value = value; cell.alignment = { vertical: "top", wrapText: true, horizontal: [4, 8, 9, 10].includes(valueIndex) ? "right" : [0, 1, 5].includes(valueIndex) ? "center" : "left" }; cell.border = thinBorder; cell.font = BODY_FONT; });
    const itemLines = Math.max(1, Math.ceil(display(item.item_name_snapshot).length / 34), Math.ceil(display(item.specification).length / 36));
    dataRow.height = Math.min(72, 18 + itemLines * 14);
    dataRow.getCell(8).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ENTRY_FILL } };
    dataRow.getCell(9).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ENTRY_FILL } };
    dataRow.getCell(10).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ENTRY_FILL } };
    dataRow.getCell(11).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ENTRY_FILL } };
    dataRow.getCell(12).value = { formula: `IF(OR(F${19 + index}="",J${19 + index}=""),"",F${19 + index}*J${19 + index}*(1+IF(K${19 + index}="",0,K${19 + index})))` };
    dataRow.getCell(12).numFmt = '#,##0.00';
    dataRow.getCell(11).numFmt = '0.00%';
  }
  const firstItemRow = 19;
  const lastItemRow = firstItemRow + Math.max(0, (row.items || []).length - 1);
  const totalsRow = firstItemRow + (row.items || []).length + 1;
  sheet.getCell(`J${totalsRow}`).value = "Subtotal";
  sheet.getCell(`L${totalsRow}`).value = { formula: (row.items || []).length ? `IF(COUNT(F${firstItemRow}:F${lastItemRow})+COUNT(J${firstItemRow}:J${lastItemRow})=0,"",SUMPRODUCT(F${firstItemRow}:F${lastItemRow},J${firstItemRow}:J${lastItemRow}))` : '""' };
  sheet.getCell(`J${totalsRow + 1}`).value = "Total Tax";
  sheet.getCell(`L${totalsRow + 1}`).value = { formula: (row.items || []).length ? `IF(L${totalsRow}="","",SUMPRODUCT(F${firstItemRow}:F${lastItemRow},J${firstItemRow}:J${lastItemRow},K${firstItemRow}:K${lastItemRow}))` : '""' };
  sheet.getCell(`J${totalsRow + 2}`).value = "Freight / Other Charges";
  sheet.getCell(`L${totalsRow + 2}`).value = { formula: `IFERROR(VALUE(I12),0)` };
  sheet.getCell(`J${totalsRow + 3}`).value = "Grand Total";
  sheet.getCell(`L${totalsRow + 3}`).value = { formula: `IF(L${totalsRow}="","",L${totalsRow}+L${totalsRow + 1}+L${totalsRow + 2})` };
  for (let rowNumber = totalsRow; rowNumber <= totalsRow + 3; rowNumber += 1) {
    sheet.getCell(`J${rowNumber}`).font = { ...BODY_FONT, bold: rowNumber === totalsRow + 3, color: { argb: GREEN } };
    sheet.getCell(`L${rowNumber}`).font = { ...BODY_FONT, bold: rowNumber === totalsRow + 3 };
    sheet.getCell(`J${rowNumber}`).alignment = { horizontal: "right", vertical: "middle" };
    sheet.getCell(`L${rowNumber}`).alignment = { horizontal: "right", vertical: "middle" };
    sheet.getCell(`J${rowNumber}`).border = thinBorder;
    sheet.getCell(`L${rowNumber}`).border = thinBorder;
    sheet.getRow(rowNumber).height = 20;
  }
  const signatureRow = totalsRow + 5;
  sheet.getCell(`B${signatureRow}`).value = "Authorized Representative / Signature / Stamp";
  sheet.mergeCells(`B${signatureRow}:E${signatureRow}`);
  sheet.mergeCells(`F${signatureRow}:K${signatureRow + 1}`);
  sheet.getCell(`B${signatureRow}`).font = { name: "Arial", size: 10, bold: true, color: { argb: GREEN } };
  sheet.getCell(`F${signatureRow}`).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ENTRY_FILL } };
  sheet.getCell(`F${signatureRow}`).alignment = { vertical: "top", wrapText: true };
  sheet.getRow(signatureRow).height = 28;
  sheet.getRow(signatureRow + 1).height = 28;
  sheet.getCell(`B${signatureRow + 3}`).value = "Please complete the yellow cells and return the workbook with your quotation.";
  sheet.mergeCells(`B${signatureRow + 3}:L${signatureRow + 3}`);
  sheet.getCell(`B${signatureRow + 3}`).font = { name: "Arial", size: 9, italic: true, color: { argb: GREEN } };

  sheet.views = [{ state: "frozen", xSplit: 1, ySplit: 18, showGridLines: false }];
  sheet.autoFilter = { from: `B18`, to: `L${18 + Math.max(1, (row.items || []).length)}` };
  sheet.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, horizontalDpi: 300, verticalDpi: 300, margins: { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 }, printArea: `B2:L${signatureRow + 3}`, printTitlesRow: "18:18" };
  return workbook.xlsx.writeBuffer();
}
