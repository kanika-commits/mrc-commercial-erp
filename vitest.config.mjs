import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  cacheDir: process.env.VITEST_CACHE_DIR || undefined,
  resolve: { alias: { "@": root, "next/server": `${root}/scripts/test-support/next-server.mjs` } },
  test: {
    environment: "node",
    include: ["scripts/stage4d4/**/*.test.mjs"],
    exclude: [
      "scripts/stage4d4/client-supabase-access.test.mjs",
      "scripts/stage4d4/direct-browser-boundaries.test.mjs",
      "scripts/stage4d4/server-supabase-security-contract.test.mjs",
      "scripts/stage4d4/abcorg-super-admin-repair-contract.test.mjs",
      "scripts/stage4d4/organization-vault-contract.test.mjs",
      "scripts/stage4d4/phase1-module-catalog-seed.test.mjs",
      "scripts/stage4d4/vendor-child-schema-contract.test.mjs",
      "scripts/stage4d4/work-order-document-migrations.test.mjs",
      "scripts/stage4d4/credit-note-foundation-compat.test.mjs",
      "scripts/stage4d4/disposable-combined-cleanup.test.mjs",
      "scripts/stage4d4/labour-database-bundle-contract.test.mjs",
      "scripts/stage4d4/labour-foundation-table-compat.test.mjs",
    ],
    reporters: ["default"],
  },
});
