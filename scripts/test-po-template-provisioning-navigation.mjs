import fs from "node:fs";

const shell = fs.readFileSync("components/AppShell.tsx", "utf8");
const templatePage = fs.readFileSync("app/settings/purchase-order-masters/po-templates/page.tsx", "utf8");
const masterData = fs.readFileSync("app/api/procurement/purchase-orders/master-data/route.ts", "utf8");
const draftFreeze = fs.readFileSync("supabase/migrations/202608310003_procurement_po_template_freeze.sql", "utf8");

if (!shell.includes('navLeaf("PO Templates", "procurement_purchase_orders", "/settings/purchase-order-masters/po-templates")')) {
  throw new Error("PO Template provisioning route is not exposed through the authorized settings navigation.");
}
for (const marker of ["readiness_status", "A template source PDF or DOCX is required"]) {
  if (!templatePage.includes(marker)) throw new Error(`PO Template provisioning contract missing: ${marker}`);
}
if (!masterData.includes("procurement_purchase_order_templates") || !masterData.includes("procurement_purchase_order_template_versions")) throw new Error("PO Template API is not backed by the required tables.");
for (const marker of ["t.organization_id = p_organization_id", "t.company_id = p_company_id", "t.is_default", "v.readiness_status = ''ready''"]) {
  if (!draftFreeze.includes(marker)) throw new Error(`Tenant-scoped PO template lookup missing: ${marker}`);
}
console.log("PASS: PO Template provisioning is exposed and tenant-scoped");
