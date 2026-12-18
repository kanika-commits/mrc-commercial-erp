import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PDFDocument } from "pdf-lib";
import { inflateSync } from "node:zlib";

const rendererPath = path.resolve("tmp", `work-order-items-pagination-${process.pid}.ts`);
const source = fs.readFileSync("lib/workOrderPdfRenderer.server.ts", "utf8").replace(
  'import { adminClient } from "@/lib/serverProcurementAccess";',
  "const adminClient = () => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) }) }) }) }) }), storage: { from: () => ({ download: async () => ({ data: null }) }) } });",
);
fs.mkdirSync(path.dirname(rendererPath), { recursive: true });
fs.writeFileSync(rendererPath, source);

try {
  const { renderWorkOrderPdf } = await import(`${pathToFileURL(rendererPath).href}?fixture=${Date.now()}`);
  const longDescription = "Long road-work description ".repeat(220);
  const bytes = await renderWorkOrderPdf({
    wo_type: "Contractor (Material)", wo_number: "IIITSONIPA/MRC-TECH/009", wo_date: "2026-12-18",
    company: { company_name: "MRC Tech Solutions Pvt. Ltd." }, site: { site_name: "IIIT Sonepat" }, vendor_snapshot: { vendor_name: "Kimat Mahto" },
    items: [{ item_header_snapshot: "Road Work", description_snapshot: longDescription, additional_description_snapshot: "Additional scope ".repeat(20), mode_of_measurement_snapshot: "Measurement by running metre and detailed site verification ".repeat(8), quantity: 286000, unit_snapshot: "Job", unit_rate: 1000, gst_rate: 18, total_amount: 337480000 }],
    total_basic_amount: 286000000, total_gst_amount: 51480000, total_amount: 337480000,
    work_order_key_terms: { inclusions: [], exclusions: [], additional: [] }, standard_terms_snapshot: "Terms.",
    created_by_name: "Fixture User", created_by_email: "fixture@example.test",
  }, { header: null, footer: null });
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= 3, "very long item fixture should span more than two pages");
  const pageStreams = pdf.getPages().map((pdfPage) => pdfPage.node.Contents().asArray().map((ref) => {
    const stream = pdf.context.lookup(ref);
    return inflateSync(Buffer.from(stream.getContents())).toString("latin1");
  }).join("\n"));
  assert.ok(pageStreams.every((stream) => stream.length > 0), "every rendered page should contain drawing operations");
  assert.match(source, /if \(sectionHeading\)[\s\S]*?draw\(sectionHeading, LEFT, y, 10, true\)[\s\S]*?drawRow\(headers, true\);/, "section heading must be emitted before the table header");
  assert.match(source, /sectionHeading = ""/);
  assert.match(source, /const drawRowParts/);
  assert.match(source, /while \(remaining\.some/);
  assert.match(source, /const fitSize = \(text: string, width: number, size: number/);
  assert.match(source, /numericColumn = \(index: number\)/);
  assert.match(source, /const fitted = fitSize\(line/);
  assert.match(source, /numericColumn = \(index: number\) => layoutName === "Work Order Items"/);
  assert.match(source, /\], BODY_SIZE, row\.wo_type === "Daily Wage" \? "Labour rate for 8 hours of work\." : "", row\.wo_type === "Daily Wage" \? "Daily Wage" : "Work Order Items", "ITEMS"\)/);
  assert.match(source, /ensure\(headingHeight \+ rowHeightFor\(rowPartsFor\(headers, true\)\)\)/);
  console.log("Work Order Items heading/header/first-row pagination regression passed.");
} finally {
  if (fs.existsSync(rendererPath)) fs.unlinkSync(rendererPath);
}
