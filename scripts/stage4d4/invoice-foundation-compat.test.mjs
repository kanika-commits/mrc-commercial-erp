import { describe, expect, it } from "vitest";
import fs from "node:fs";

const sql = fs.readFileSync("supabase/migrations/202612010005_invoice_foundation_compat.sql", "utf8");
const invoiceRoute = fs.readFileSync("app/api/invoices/route.ts", "utf8");
const documentRoute = fs.readFileSync("app/api/invoices/documents/route.ts", "utf8");

describe("invoice foundation compatibility contract", () => {
  it("covers invoice, ITC, and document columns used by routes", () => {
    for (const token of [
      "create table if not exists public.invoices",
      "create table if not exists public.invoice_documents",
      "itc_status",
      "invoice_documents_invoice_organization_fk",
      "invoices_vendor_organization_fk",
      "invoices_work_order_organization_fk",
      "invoice-documents",
    ]) expect(sql).toContain(token);
  });

  it("keeps database and Storage access server-only", () => {
    expect(sql).toMatch(/revoke all on table public\.invoices from public, anon, authenticated/i);
    expect(sql).toMatch(/grant all on table public\.invoices to service_role/i);
    expect(sql).toMatch(/create policy invoice_documents_service_role_(select|insert|update|delete)/i);
    expect(sql).not.toMatch(/insert into public\.(erp_modules|role_permissions|user_permissions|organization_modules)/i);
  });

  it("matches tenant checks and private invoice document paths in source", () => {
    expect(invoiceRoute).toMatch(/organization_id: workOrder\.organization_id/);
    expect(invoiceRoute).toMatch(/eq\("organization_id", invoice\.organization_id\)/);
    expect(invoiceRoute).toMatch(/pending\/\$\{invoice\.id\}/);
    expect(documentRoute).toMatch(/loadApprovalScope|organizationScope/);
    expect(documentRoute).toMatch(/invoice-documents/);
  });
});
