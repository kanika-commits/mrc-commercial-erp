import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const migration = fs.readFileSync(
  path.join(process.cwd(), "supabase/migrations/202611270013_reimbursement_foundation_compat.sql"),
  "utf8",
);

describe("reimbursement foundation compatibility migration", () => {
  it("fails closed when the payment parent is not present", () => {
    expect(migration).toContain("payout linkage remains deferred");
    expect(migration).not.toContain("payment_id uuid");
  });

  it("creates the final route-required reimbursement shape without browser grants", () => {
    for (const name of [
      "reimbursement_claims",
      "reimbursement_documents",
      "reimbursement_status_history",
      "organization_id",
      "amount",
      "gst_amount",
      "total_amount",
      "drive_sync_status",
    ]) expect(migration).toContain(name);
    expect(migration).toContain("revoke all on table public.reimbursement_claims from public, anon, authenticated");
    expect(migration).toContain("grant all on table public.reimbursement_claims to service_role");
    expect(migration).not.toMatch(/insert into public\.(erp_modules|role_permissions|user_permissions|organization_modules)/i);
    expect(migration).not.toContain("payment_id uuid");
  });

  it("keeps reimbursement storage private and server-mediated", () => {
    expect(migration).toContain("'reimbursement-documents', 'reimbursement-documents', false");
    expect(migration).toContain("to service_role using (bucket_id = 'reimbursement-documents')");
    expect(migration).not.toMatch(/to (anon|authenticated)\b/i);
  });
});
