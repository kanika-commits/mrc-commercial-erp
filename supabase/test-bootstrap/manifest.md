# Bootstrap reconciliation manifest

## Source inputs

- External schema-only snapshot: `/Users/kanikapuri/Documents/siteqube-tenant-clone-checkpoints/mrc-public-schema-only.sql`.
- ACL-inclusive schema-only snapshot: `/Users/kanikapuri/Documents/siteqube-tenant-clone-checkpoints/mrc-public-schema-with-acl.sql`.
- Current working-tree migrations: 191 SQL files.
- Tracked migrations: 187 SQL files.
- Additional untracked migrations:
  - `202611250001_labour_bulk_hard_delete_organization_scope.sql`
  - `202611250002_labour_transfer_organization_predicates.sql`
  - `202611250003_labour_rpc_organization_wrappers.sql`
  - `202611260001_organization_storage_configurations.sql`
- `supabase/config.toml`: absent.

## Confirmed hosted TEST state

The separate `ERP Clone Local` TEST project was checked read-only in its SQL Editor and is treated here as an empty application schema with Supabase-managed dependencies already provisioned:

- `public.organizations` does not exist.
- `public` contains zero base tables.
- `auth.users` exists.
- `storage.buckets` exists.
- The check was read-only and the project reference is distinct from MRC.

This confirms that the application schema still needs a reviewed bootstrap, while Auth and Storage internals must remain managed by Supabase. It does not authorize applying this package or any migration.

The snapshot contains no `COPY`, `INSERT`, or sequence-value data statements. No connection strings, private-key blocks, or password/secret assignment literals were detected. It does contain schema identifiers and function parameters containing words such as `token`; those are not credential values.

## Snapshot object inventory

The snapshot is primarily the `public` application schema and contains approximately:

| Object | Count | Disposition |
|---|---:|---|
| Tables | 245 | Use only as source evidence for a reviewed foundation; do not apply raw snapshot. |
| Sequences | 3 | Reconcile with reviewed foundation and migration ownership. |
| Functions | 202 | Review signatures/bodies; exclude MRC-only maintenance behavior unless explicitly approved. |
| Indexes | 396 | Recreate through the reviewed foundation/migrations only. |
| Triggers | 36 | Reconcile function dependencies and ordering before creation. |
| Policies | 18 | Must be reviewed against clone tenant policies; snapshot policies are not automatically authoritative. |
| Views/types | 0 | No snapshot objects of these types were detected. |
| Grants | 0 | Snapshot does not provide a grant baseline. Migration grants/revokes require separate review. |

The snapshot references `auth.users`, but does not define Supabase Auth. It contains no Storage schema or Storage bucket definitions.

## Clone migration disposition

### Tracked migrations — include exactly once, after a reviewed foundation

All 187 tracked files under `supabase/migrations/*.sql` are retained as the clone’s ordered change set. They must not be replayed blindly over the raw snapshot. Their lexical timestamp order is the only supported order visible in the repository.

The static comparison found 142 migration-created tables represented by name in the snapshot and 132 altered tables already represented by name. This indicates that most migrations describe changes already present in the snapshot, not that they are safe to skip: column definitions, constraints, function bodies, policies, grants, and triggers still require semantic reconciliation.

### Untracked migrations — excluded from any install until explicitly reviewed

These are preserved dirty work and are not silently incorporated into a bootstrap artifact:

- `202611250001_labour_bulk_hard_delete_organization_scope.sql` — tenant-safety RPC change.
- `202611250002_labour_transfer_organization_predicates.sql` — tenant-safety predicate change.
- `202611250003_labour_rpc_organization_wrappers.sql` — tenant-safety RPC wrapper change.
- `202611260001_organization_storage_configurations.sql` — organization storage configuration table and OAuth-state functions.

The last file introduces the only migration-created table not represented in the snapshot: `organization_storage_configurations`. It also introduces these snapshot-missing functions: `save_organization_storage_configuration`, `begin_organization_drive_oauth`, `consume_organization_drive_oauth_state`, and `revoke_organization_storage_configuration`.

## Snapshot-missing clone objects

The snapshot does not contain these migration-defined functions:

- `delete_procurement_master_graph_atomic`
- `assert_labour_transfer_attendance_editable`
- `guard_labour_transfer_attendance`
- `save_organization_storage_configuration`
- `begin_organization_drive_oauth`
- `consume_organization_drive_oauth_state`
- `revoke_organization_storage_configuration`

The first three come from tracked later migrations; the last four come from the untracked organization-storage migration. They must be created through their reviewed migrations, not hand-copied into a baseline.

## Dependency and security dispositions

| Area | Evidence | Disposition |
|---|---|---|
| Auth | One migration references `auth.users`; the hosted TEST project confirms `auth.users` exists. | Exclude Auth internals; only apply reviewed application-side references after the public schema order is proven. |
| Storage | Migration source contains Storage bucket/object references; the hosted TEST project confirms `storage.buckets` exists, while the snapshot has no Storage schema. | Exclude Storage internals; review bucket creation, object policies, and grants as managed-schema dependencies before including any bucket statements. |
| RLS | 48 migration files enable RLS; snapshot has 18 policies. | Reconcile policy-by-policy; no automatic trust or omission. |
| Grants | The ACL-inclusive snapshot contains 843 `GRANT`, 176 `REVOKE`, and 24 default-privilege statements. Migration source spans 116 grant-bearing and 86 revoke-bearing files. | ACL evidence is now available, but provenance, ordering, role ownership, and parity with the migration chain remain unproven; broad `anon`/`authenticated` access requires explicit review. |
| Functions | Snapshot bodies/signatures may differ from migration definitions. | Compare signatures and security settings before replacing or replaying. |
| Triggers | Snapshot contains 36 triggers. | Verify trigger function existence and ordering before applying later definitions. |
| Data | Snapshot has no table-data statements. | Safe with respect to business data export, but static seed inserts in migrations still need review. |
| Environment | `supabase/config.toml` is absent; migrations contain environment/provider references. | Local CLI emulation would need reviewed configuration; this is not itself a blocker for a hosted SQL Editor plan. |

## ACL-inclusive snapshot reconciliation

The new snapshot is still schema-only and public-schema-only, but unlike the earlier export it includes ACL statements. It contains no `COPY` or `INSERT` data statements, 18 policies, 213 RLS enablements, 10 `auth.users` references, and no Storage schema. The ACL lines are evidence for review only; they are not copied into a bootstrap artifact because the migration chain’s effective role grants, revokes, policy creation path, and ordering have not been proven equivalent.

The confirmed hosted state resolves the managed-schema existence question, but not the application bootstrap: `public` is empty, so `public.organizations` and all other ERP tables/functions/triggers/policies still need a reviewed, ordered application-schema plan.

## Candidate bootstrap decision

No executable candidate SQL is produced from this review. The ACL-inclusive snapshot supplies a public-schema reference, but the clone still has a required delta for `organization_storage_configurations` and seven snapshot-missing functions: `delete_procurement_master_graph_atomic`, `assert_labour_transfer_attendance_editable`, `guard_labour_transfer_attendance`, `save_organization_storage_configuration`, `begin_organization_drive_oauth`, `consume_organization_drive_oauth_state`, and `revoke_organization_storage_configuration`. In addition, 18 migrations contain data-dependent behavior, 106 migration files are security/ACL-related in the disposition, and Storage bucket/object policy ordering remains unproven against the already-provisioned managed Storage schema. These items must be reconciled before any SQL editor package can be called install-ready.

## Focused data-dependent review

The 18 data-marked migrations split as follows. These are source-backed dispositions, not permission to execute them:

### Clean-install schema or index effects — candidate schema phase

- `202606170001_create_deleted_records_audit.sql`
- `202606170002_create_work_order_drive_folders.sql`
- `202606260001_create_vendor_audit_logs.sql`
- `202609060001_procurement_purchase_orders_non_rfq_baseline.sql`
- `202609070001_store_grn_schema_baseline.sql`
- `202610310003_system_activity_query_indexes.sql`

These contain table/index foundation work without business-row inserts or existing-row repair. They still require dependency, RLS, grant, and function-order review.

### Required reference or permission seeds — separate idempotent seed phase

- `202607220002_seed_hr_departments_designations.sql`
- `202607280004_add_labour_workers_import_permission.sql`
- `202607290004_expand_labour_trade_master.sql`
- `202608080001_add_employee_attendance_approval_module.sql`
- `202608100003_add_hr_attendance_register_permission.sql`
- `202609070005_store_goods_receipts_permission_compatibility.sql`
- `202609070006_settings_po_master_permissions.sql`

These write reference or permission rows and must be reviewed for synthetic-only, idempotent behavior and tenant/global scope. They must not import MRC business data.

### Backfills or repairs requiring existing business rows — excluded from clean bootstrap

- `202606260002_backfill_vendor_audit_logs.sql`
- `202608010003_rename_labour_work_work_order_type.sql`
- `202608310003_procurement_po_template_freeze.sql`
- `202609050001_labour_attendance_historical_date_status_repair.sql`
- `202610160002_work_order_pilot_ra_bill_work_order_number_scope.sql`

These depend on pre-existing rows or repair historical values. They cannot be included in a blank-database bootstrap without changing their business behavior.

## Required phase order

1. Review the public application foundation against the ACL snapshot; do not copy the raw dump.
2. Apply only the reviewed application schema, functions, triggers, grants, revokes, and RLS policies in dependency order.
3. Apply tenant-specific deltas, including `organization_storage_configurations` and the seven missing functions, after their parent tables and security contracts exist.
4. Reconcile Storage bucket creation and object policies against managed `storage.buckets`/`storage.objects`; do not recreate managed schemas.
5. Apply only approved synthetic reference/permission seeds.
6. Keep business-row backfills and repairs out of clean installation.

## Deliberately excluded

- Raw snapshot contents.
- MRC roles, ownership, privileges, database settings, and runtime-specific objects.
- Auth internals and Storage internals managed by Supabase.
- Business data, credentials, tokens, URLs containing secrets, and environment files.
- Any migration body copied into a new baseline without semantic review.

## Candidate SQL disposition

`supabase/test-bootstrap/bootstrap.sql` was **not created**. Source evidence does not prove a safe executable baseline because managed Auth/Storage foundations, grants, policies, function-body compatibility, and local project configuration are incomplete.

The complete one-row-per-migration classification is recorded in `migration-disposition.md`. No migration is classified as superseded because checked-in source does not establish a safe supersession relationship.

## Phase 1 control-plane dependency trace

The traced login/bootstrap/onboarding dependency set is:

- Hostname resolution: `organization_domains(hostname, organization_id, status, slug[, is_primary])` joined to active `organizations`; `resolveTenantContextForRequest` then validates active membership, roles, organization assignments, company assignments, and organization-level site assignments.
- Login and `/api/branding`: `organization_domains`, active `organizations`, and tenant-owned `organization_branding`; unrecognized or inactive hosts fail closed.
- `/api/admin/bootstrap`: the same verified hostname context plus `erp_module_groups` and `erp_modules` for navigation metadata, with the authenticated account context and role codes.
- Platform Owner authorization: active `roles.role_code = platform_owner` through `user_roles`; this is global and must not be inserted as an organization member.
- Organization onboarding: `/api/admin/create-organization` uses managed Auth administration plus `organizations`, `companies`, `profiles`, `roles`, `user_roles`, and `user_access_assignments`. It creates a tenant `super_admin` role assignment and organization/company access, but the route does not provide one atomic source-backed creation of `organization_domains`, `sites`, `organization_branding`, or `organization_modules`.
- Module availability: the existing `organization_modules` model is organization-scoped and must be reused. The current bootstrap/navigation path also reads global `erp_module_groups` and `erp_modules`; module enablement and API entitlement enforcement are separate prerequisites.

Phase 1 cannot safely produce a complete SQL package from the available evidence because the current onboarding write path does not establish all records required for a usable hostname-resolved workspace, and no source-backed atomic seed contract covers domain, site, branding, and module state together. A partial seed would create an organization that still cannot reliably resolve or authorize through the actual app flow.

## Final blocker review: functions, triggers, Storage, and module controls

### Missing tenant/RPC objects

Source review confirms all seven snapshot-missing functions are declared `SECURITY DEFINER` and contain `search_path` configuration references:

- `delete_procurement_master_graph_atomic` — `202609100011_procurement_master_graph_delete.sql`; organization predicates are present, but its execute-grant and dependency ordering still require final least-privilege review.
- `assert_labour_transfer_attendance_editable` and `guard_labour_transfer_attendance` — `202611180001_labour_transfer_attendance_guard.sql`; both are tied to a trigger-bearing migration, and trigger/function ordering plus execute exposure is not proven from the snapshot alone.
- `save_organization_storage_configuration`, `begin_organization_drive_oauth`, `consume_organization_drive_oauth_state`, and `revoke_organization_storage_configuration` — `202611260001_organization_storage_configurations.sql`; the parent table is absent from the snapshot, and OAuth-state/credential-reference grants and replay protections must be reconciled before inclusion.

The snapshot cannot establish whether the final function bodies, `search_path`, execute grants, and trigger dependencies match the clone source. These objects remain required deltas, not candidate SQL.

### Storage

The hosted TEST project already has managed `storage.buckets`, but the snapshot has no Storage schema and the clone contains 30 Storage-related migration files. Source review must still separate bucket creation from `storage.objects` policies and verify private-path predicates, role grants, and ordering. No Storage statement is included in an executable artifact.

### Per-organization module controls

The clone already has `public.organization_modules`, created/secured by `202609090005_siteqube_platform_phase1_bootstrap_compatibility.sql` and repaired by `202609090004_siteqube_platform_phase1_compatibility_repair.sql`. The model has organization/module uniqueness and an enabled flag, with RLS and service-role-only table access. No duplicate entitlement table is proposed. A prerequisite for enforcing switches is API-level entitlement checks against the verified organization before each module’s route/action; the bootstrap alone cannot prove that application-wide enforcement.

The new `202611260002_provision_organization_control_plane.sql` file is a candidate migration outside the existing 191-file disposition. It is not included in the 191 count and has not been applied. It depends on the reviewed public foundation, managed Auth, and the existing Phase 1 control-plane tables.
