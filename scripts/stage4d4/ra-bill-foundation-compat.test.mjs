import { describe, expect, it } from "vitest";
import fs from "node:fs";

const sql = fs.readFileSync("supabase/migrations/202612010007_ra_bill_foundation_compat.sql", "utf8");
const route = fs.readFileSync("app/api/ra-bills/route.ts", "utf8");
const detail = fs.readFileSync("app/api/ra-bills/[id]/route.ts", "utf8");

describe("RA Bill foundation compatibility contract", () => {
  it("covers the commercial tables and organization-owned parent links", () => {
    for (const token of ["create table if not exists public.ra_bills", "create table if not exists public.ra_bill_documents", "create table if not exists public.ra_bill_rejections", "ra_bills_work_order_organization_fk", "ra_bills_vendor_organization_fk", "ra_bill_documents_bill_organization_fk", "file_path"]) expect(sql).toContain(token);
  });
  it("keeps tables and private documents server-only", () => {
    expect(sql).toMatch(/revoke all on table public\.ra_bills, public\.ra_bill_documents, public\.ra_bill_rejections from public, anon, authenticated/i);
    expect(sql).toMatch(/grant all on table public\.ra_bills, public\.ra_bill_documents, public\.ra_bill_rejections to service_role/i);
    expect(sql).toMatch(/create policy ra_bill_documents_service_role_(select|insert|update|delete)/i);
  });
  it("matches existing route storage and organization paths", () => {
    expect(route).toMatch(/const DOCUMENT_BUCKET = "ra-bill-documents"/);
    expect(route).toMatch(/organization_id: workOrder\.organization_id/);
    expect(detail).toMatch(/eq\("organization_id", bill\.organization_id\)/);
  });
});
