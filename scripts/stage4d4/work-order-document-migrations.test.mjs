import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const documents = fs.readFileSync("supabase/migrations/202611270011_work_order_documents.sql", "utf8");
const storage = fs.readFileSync("supabase/migrations/202611270012_work_order_document_storage.sql", "utf8");
const lifecycle = fs.readFileSync("lib/workOrderDocumentLifecycle.server.ts", "utf8");
const createRoute = fs.readFileSync("app/api/work-orders/create/route.ts", "utf8");
const documentsRoute = fs.readFileSync("app/api/work-orders/documents/route.ts", "utf8");

test("document migration creates the lifecycle columns and composite tenant parent key", () => {
  for (const column of ["id uuid", "organization_id uuid not null", "work_order_id uuid not null", "file_name text not null", "file_url text not null", "file_path text not null", "uploaded_at timestamptz", "drive_sync_key text", "drive_sync_status text", "drive_sync_error text"]) {
    assert.match(documents, new RegExp(column.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(documents, /work_orders_organization_id_id_uidx[\s\S]*on public\.work_orders \(id, organization_id\)/);
  assert.match(documents, /foreign key \(work_order_id, organization_id\)[\s\S]*references public\.work_orders \(id, organization_id\)/);
  assert.match(documents, /on delete cascade/);
  assert.match(documents, /work_order_documents_drive_sync_key_uidx/);
  assert.match(documents, /revoke all on table public\.work_order_documents from public, anon, authenticated/);
  assert.match(documents, /grant all on table public\.work_order_documents to service_role/);
});

test("storage migration is private, retry-safe, and denies browser roles for every operation", () => {
  assert.match(storage, /values \('work-order-documents', 'work-order-documents', false\)/);
  assert.match(storage, /on conflict \(id\) do update set public = false/);
  for (const operation of ["select", "insert", "update", "delete"]) {
    assert.match(storage, new RegExp(`work_order_documents_deny_browser_${operation}`));
    assert.match(storage, new RegExp(`for ${operation} to public`));
  }
  assert.match(storage, /bucket_id <> 'work-order-documents'/g);
  assert.doesNotMatch(storage, /grant .*anon|grant .*authenticated/i);
});

test("runtime lifecycle uses the same private bucket and tenant-prefixed pending paths", () => {
  assert.match(lifecycle, /WORK_ORDER_DOCUMENT_BUCKET = "work-order-documents"/);
  assert.match(lifecycle, /pending\/\$\{organizationId\}\/\$\{workOrderId\}\//);
  assert.match(lifecycle, /\.upload\(filePath/);
  assert.match(lifecycle, /\.remove\(uniquePaths\)/);
});

test("all pending Work Order document paths remain private when storage configuration exists", () => {
  assert.doesNotMatch(createRoute, /getPublicUrl\(/);
  assert.match(createRoute, /file_url: filePath, file_path: filePath/);
  assert.match(documentsRoute, /\.from\(DOCUMENT_BUCKET\)\s*\.createSignedUrl/);
  assert.doesNotMatch(documentsRoute, /organization-work-order-documents/);
});

test("migration contracts do not contain destructive data operations", () => {
  for (const source of [documents, storage]) {
    assert.doesNotMatch(source, /\b(drop|truncate|delete from|update\s+public\.|insert into public\.)\b/i);
  }
});
