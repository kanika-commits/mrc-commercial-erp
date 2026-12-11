import { describe, expect, it } from "vitest";
import fs from "node:fs";

const sql = fs.readFileSync("supabase/migrations/202612010008_debit_note_foundation_compat.sql", "utf8");
const route = fs.readFileSync("app/api/debit-notes/route.ts", "utf8");
const recovery = fs.readFileSync("app/api/debit-notes/recovery-drafts/[id]/route.ts", "utf8");

describe("Debit Note foundation compatibility contract", () => {
  it("covers commercial, rejection, and recovery-link columns", () => {
    for (const token of ["create table if not exists public.debit_notes", "create table if not exists public.debit_note_documents", "create table if not exists public.debit_note_rejections", "source_purchase_order_id", "source_purchase_order_documents", "debit_notes_source_po_organization_fk"]) expect(sql).toContain(token);
  });
  it("keeps tables and private documents server-only", () => {
    expect(sql).toMatch(/revoke all on table public\.debit_notes, public\.debit_note_documents, public\.debit_note_rejections from public, anon, authenticated/i);
    expect(sql).toMatch(/grant all on table public\.debit_notes, public\.debit_note_documents, public\.debit_note_rejections to service_role/i);
    expect(sql).toMatch(/create policy debit_note_documents_service_role_(select|insert|update|delete)/i);
  });
  it("matches the existing route bucket and organization paths", () => {
    expect(route).toMatch(/const DOCUMENT_BUCKET = "debit-note-documents"/);
    expect(route).toMatch(/organization_id: workOrder\.organization_id/);
    expect(recovery).toMatch(/eq\("organization_id", result\.note\.organization_id\)/);
  });
});
