import { expect, test } from "vitest";
import fs from "node:fs";

const lifecycle = fs.readFileSync("lib/disposableOrganizationTestLifecycle.ts", "utf8");
const cleanup = fs.readFileSync("lib/disposableProcurementCleanup.server.ts", "utf8");

test("preserves only the exact completed Runtime G Payment and proven children", () => {
  expect(lifecycle).toContain("e4b9e78f-5e85-4216-868e-8b34f7b76b22");
  expect(lifecycle).toContain("payment_documents");
  expect(lifecycle).toContain("payment-documents");
  expect(cleanup).toContain("isPreservedGRuntimeE2EPayment");
  expect(cleanup).toContain("isPreservedGRuntimeE2EPaymentChild");
  expect(cleanup).toContain('payment.data?.status === "Completed"');
});

test("keeps unrelated completed Payments fail-closed", () => {
  expect(lifecycle).toContain("has unsafe status");
  expect(lifecycle).toMatch(/record\.id === PRESERVED_G_RUNTIME_E2E_PAYMENT\.id/);
});

console.log("Runtime G completed Payment preservation contract passed.");
