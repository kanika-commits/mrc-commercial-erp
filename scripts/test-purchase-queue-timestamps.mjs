import assert from "node:assert/strict";
import fs from "node:fs";

const migration = fs.readFileSync(
  "supabase/migrations/202612040017_purchase_queue_timestamps_compat.sql",
  "utf8",
);
assert.match(migration, /add column if not exists purchase_pending_at timestamptz/);
assert.match(migration, /add column if not exists purchase_taken_up_at timestamptz/);
assert.match(migration, /alter table if exists public\.purchase_requisitions/);
console.log("Purchase Queue timestamp compatibility checks passed.");
