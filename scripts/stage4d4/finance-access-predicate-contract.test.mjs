import { describe, expect, it } from "vitest";
import fs from "node:fs";

const readiness = fs.readFileSync("lib/platformModuleReadiness.ts", "utf8");
const files = {
  invoice: fs.readFileSync("app/api/invoices/route.ts", "utf8"),
  payment: fs.readFileSync("app/api/payments/route.ts", "utf8"),
  raBill: fs.readFileSync("app/api/ra-bills/[id]/route.ts", "utf8"),
  debitNote: fs.readFileSync("app/api/debit-notes/route.ts", "utf8"),
};

describe("Finance/RA access phase contract", () => {
  it("records applied-foundation runtime blockers instead of stale missing-schema claims", () => {
    for (const phrase of [
      "Invoice schema, ITC fields, ownership constraints, and private document storage are reported applied",
      "Payment schema, parent ownership constraints, and private document storage are reported applied",
      "RA Bill schema, rejection records, ownership constraints, and private document storage are reported applied",
      "Debit Note schema, recovery-link columns, ownership constraints, and private document storage are reported applied",
    ]) expect(readiness).toContain(phrase);
  });

  it("keeps final mutations organization-scoped", () => {
    expect(files.invoice).toMatch(/\.eq\("id", invoiceId\)\s*\.eq\("organization_id", invoice\.organization_id\)/s);
    expect(files.payment).toMatch(/\.eq\("id", paymentId\)\s*\.eq\("organization_id", payment\.organization_id\)/s);
    expect(files.raBill).toMatch(/\.eq\("id", raBillId\)\s*\.eq\("organization_id", raBill\.organization_id\)/s);
    expect(files.debitNote).toMatch(/\.eq\("id", debitNoteId\)\s*\.eq\("organization_id", debitNote\.organization_id\)/s);
  });
});
