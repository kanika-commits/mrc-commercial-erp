import { describe, expect, it } from "vitest";
import fs from "node:fs";

const sql = fs.readFileSync("supabase/migrations/202612010006_payment_foundation_compat.sql", "utf8");
const route = fs.readFileSync("app/api/payments/route.ts", "utf8");

describe("payment foundation compatibility contract", () => {
  it("depends on and owns the existing tenant parents", () => {
    expect(sql).toMatch(/payment foundation requires organizations, companies, vendors, work_orders, invoices, and company_bank_accounts/i);
    for (const token of ["create table if not exists public.payments", "create table if not exists public.payment_documents", "payments_invoice_organization_fk", "payments_bank_account_organization_fk", "payment_documents_payment_organization_fk"]) expect(sql).toContain(token);
  });
  it("keeps payment tables and documents server-only", () => {
    expect(sql).toMatch(/revoke all on table public\.payments from public, anon, authenticated/i);
    expect(sql).toMatch(/grant all on table public\.payments to service_role/i);
    expect(sql).toMatch(/create policy payment_documents_service_role_(select|insert|update|delete)/i);
    expect(sql).not.toMatch(/insert into public\.(erp_modules|role_permissions|user_permissions|organization_modules)/i);
  });
  it("uses organization-scoped payment reads and writes", () => {
    expect(route).toMatch(/organization_id: organizationId/);
    expect(route).toMatch(/eq\("organization_id", tenant\.organizationId\)|eq\("organization_id", organizationId\)/);
    expect(route).toMatch(/paymentDocumentOwned/);
  });
});
