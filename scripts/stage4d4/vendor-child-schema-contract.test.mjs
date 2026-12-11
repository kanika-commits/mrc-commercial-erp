import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
const migration = fs.readFileSync(path.join(root, "supabase/migrations/202611270006_vendor_child_schema.sql"), "utf8");
const storageMigration = fs.readFileSync(path.join(root, "supabase/migrations/202611270007_vendor_private_storage.sql"), "utf8");
const auditMigration = fs.readFileSync(path.join(root, "supabase/migrations/202611270008_harden_vendor_audit_ownership.sql"), "utf8");
const collection = fs.readFileSync(path.join(root, "app/api/vendors/route.ts"), "utf8");
const detail = fs.readFileSync(path.join(root, "app/api/vendors/[id]/route.ts"), "utf8");
const documentsRoute = fs.readFileSync(path.join(root, "app/api/vendors/[id]/documents/route.ts"), "utf8");

test("vendor child schema enforces organization-owned vendor parents", () => {
  for (const table of ["vendor_contacts", "vendor_bank_accounts", "vendor_document_rules", "vendor_documents", "vendor_gstins", "vendor_msme_details"]) {
    assert.match(migration, new RegExp(`create table if not exists public\\.${table}`));
    assert.match(migration, new RegExp(`alter table public\\.%I enable row level security`));
    assert.match(migration, new RegExp(`${table}.*organization_id`, "s"));
  }
  assert.match(migration, /vendors_id_organization_key unique \(id, organization_id\)/i);
  assert.match(migration, /foreign key \(vendor_id, organization_id\)\s+references public\.vendors\(id, organization_id\)/i);
  assert.match(migration, /revoke all on table public\.%I from public, anon, authenticated/i);
  assert.match(migration, /grant all on table public\.%I to service_role/i);
});

test("vendor documents use a private, server-side storage path and reject legacy references", () => {
  assert.match(storageMigration, /insert into storage\.buckets/i);
  assert.match(storageMigration, /'Vendor-Documents'.*false/is);
  assert.match(storageMigration, /create policy vendor_documents_service_role_(select|insert|update|delete)/i);
  assert.match(collection, /createPrivateStorageAdapter/);
  assert.match(detail, /createPrivateStorageAdapter/);
  assert.match(detail, /Legacy or cross-organization vendor document references require a reviewed migration/);
  assert.doesNotMatch(collection, /loadVerifiedOrganizationDriveOperations/);
  assert.doesNotMatch(detail, /An organization-owned Vendor Drive destination is required/);
  assert.match(detail, /documentOrganizationId/);
  assert.match(documentsRoute, /requireTenantVendorPermission/);
  assert.match(documentsRoute, /eq\("organization_id", tenant\.organizationId\)/);
  assert.match(documentsRoute, /createPrivateStorageAdapter/);
  assert.match(documentsRoute, /file_url: null/);
  assert.doesNotMatch(collection, /ORGANIZATION_ID/);
  assert.doesNotMatch(detail, /ORGANIZATION_ID/);
});

test("vendor audit ownership migration fails clearly before hardening unsafe existing rows", () => {
  assert.match(auditMigration, /organization_id is null/);
  assert.match(auditMigration, /v\.organization_id <> l\.organization_id/);
  assert.match(auditMigration, /alter column organization_id set not null/);
  assert.match(auditMigration, /vendor_audit_logs_vendor_organization_fk/);
  assert.match(auditMigration, /vendor_audit_logs_action_check/);
});
