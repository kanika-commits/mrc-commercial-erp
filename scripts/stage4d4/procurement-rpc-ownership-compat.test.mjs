import fs from "node:fs";
import { describe, expect, it } from "vitest";

const migration = fs.readFileSync(new URL("../../supabase/migrations/2026112900049_procurement_requisition_rpc_ownership_compat.sql", import.meta.url), "utf8");

describe("Procurement requisition RPC ownership compatibility", () => {
  it("runs between the final RPC baseline and child ownership hardening", () => {
    expect(migration).toContain("202608130003");
    expect(migration).toContain("202611290005");
    expect(migration).toContain("add column if not exists organization_id uuid");
    expect(migration).toContain("create or replace function public.create_purchase_requisition_atomic");
  });

  it("patches material, activity, approval-step, and line-approval writes", () => {
    for (const text of [
      "purchase_requisition_items",
      "purchase_requisition_events",
      "purchase_requisition_approval_steps",
      "purchase_requisition_line_approval_state",
      "purchase_requisition_line_approval_steps",
    ]) expect(migration).toContain(text);
    expect(migration).toContain("requisition_row.organization_id");
    expect(migration).toContain("(p_header->>'organization_id')::uuid");
    expect(migration).toContain("approve_purchase_requisition_lines_atomic(uuid,uuid,jsonb,jsonb,text)");
    expect(migration).toContain("edit_purchase_requisition_lines_during_approval_atomic(uuid,uuid,jsonb,jsonb,text)");
    for (const table of [
      "purchase_requisition_items",
      "purchase_requisition_events",
      "purchase_requisition_approval_steps",
      "purchase_requisition_line_approval_state",
      "purchase_requisition_line_approval_steps",
    ]) {
      const inserts = [...migration.matchAll(new RegExp(`insert into public\\.${table}\\s*\\(([^;]*?)\\)`, "gis"))];
      expect(inserts.length, `${table} should have inserts`).toBeGreaterThan(0);
      for (const [, columns] of inserts) expect(columns).toMatch(/organization_id/i);
    }
  });

  it("keeps browser roles denied and service-role execution explicit", () => {
    expect(migration).toContain("from public, anon, authenticated");
    expect(migration).toContain("to service_role");
    expect(migration).not.toMatch(/insert\s+into\s+public\.(role_permissions|user_permissions|organization_modules|erp_modules)/i);
  });
});
