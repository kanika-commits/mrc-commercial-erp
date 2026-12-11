import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";

const scripts = [
  "backfill-work-order-drive-folders.mjs",
  "dev-cleanup-labour-import-test-workers.mjs",
  "import-drive-document-links.mjs",
  "import-invoices.mjs",
  "import-missing-vendors.mjs",
  "import-missing-work-orders.mjs",
  "import-payments.mjs",
  "import-ra-bills.mjs",
  "import-vendor-child-data.mjs",
  "import-work-order-vendors.mjs",
  "link-work-order-vendors.mjs",
  "repair-engineer-daily-group1-partial-submit.mjs",
  "repair-misclassified-ra-documents.mjs",
];

describe("Stage 4 data-changing script boundaries", () => {
  it.each(scripts)("fails closed before client creation for %s", (script) => {
    const result = spawnSync(process.execPath, [path.join("scripts", script), "--organization-id", "org-a"], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "", SUPABASE_SERVICE_ROLE_KEY: "" },
    });
    expect(result.status).not.toBe(0);
    expect(`${result.stdout}\n${result.stderr}`).toContain("disabled in the multi-tenant clone");
    expect(`${result.stdout}\n${result.stderr}`).not.toContain("Missing NEXT_PUBLIC_SUPABASE_URL");
  });
});
